"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-544 (estimate 232 s)
/**
 * FREIGHT-COST-1: receive, sell, give back, send back to the supplier, void an
 * arrival or a bill, freight, second freight and undo in a random order and on
 * different days, with costs in thirds of a cent. After every step the stock
 * account of EVERY day, cost of sales, what is received and not billed, the
 * bills' expense account, payables and the trial balance equal a model written
 * apart from the product, stock is below zero at no day's end, and the stock
 * book agrees with the journal. Each item is also held apart: its own cents
 * stand below zero on no day. The day of an undo is the product's to choose;
 * the model only judges it, and it judges every refusal.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const inventory_value_reader_js_1 = require("../helpers/inventory-value-reader.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const stock_cost_model_js_1 = require("../helpers/stock-cost-model.js");
const stock_cost_goods_back_js_1 = require("../helpers/stock-cost-goods-back.js");
const stock_cost_world_js_1 = require("../helpers/stock-cost-world.js");
const STEPS = 130;
/** Chosen because it meets every kind of step and refusal below; 8 others held the same books. */
const SEED = 8;
/** A small repeatable generator (mulberry32); a failure names its step. */
function generator(seed) {
    let state = seed;
    return (below) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) % below;
    };
}
/** Ten-thousandths as a decimal without closing zeros. */
const decimal = (units) => `${String(units / 10000n)}.${String(units % 10000n).padStart(4, '0')}`
    .replace(/0+$/u, '')
    .replace(/\.$/u, '');
/** Every reason the ledger may give for a move the model says cannot be. */
const LEAVES = /counts from|later cost was added|on goods that are no longer there|before reversing the receipt/u;
(0, node_test_1.default)('stock value, cost of sales, clearing, expense and payables stay equal to an independent model over a random order', { timeout: 600_000 }, async () => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const c = await (0, stock_cost_world_js_1.stockCosts)(w, p);
    const g = (0, stock_cost_goods_back_js_1.goodsBack)(w, p);
    const pick = generator(SEED);
    // Received goods may be dated a week back at most; the last day of the
    // goods is yesterday, so that a moment is never ahead of the clock.
    const days = [];
    for (let back = -8; back <= 1; back++)
        days.push(await c.dayFrom(back));
    const [FIRST, LAST] = [2, 7];
    const moments = new Map();
    for (const day of days)
        moments.set(day, await c.moment(day));
    let clock = FIRST;
    const now = () => days[clock];
    const at = () => moments.get(now());
    const items = [];
    for (let i = 0; i < 3; i++)
        items.push({ id: await p.newItem(), model: new stock_cost_model_js_1.ModelItem() });
    const lines = [];
    const slips = [];
    const bills = [];
    const added = [];
    const books = { sales: 0n, clearing: 0n, freight: 0n, owed: 0n };
    /** What each day changed of each item, by the model alone. */
    const stockDays = items.map(() => new Map());
    const stock = (item, day, cents) => stockDays[item].set(day, (stockDays[item].get(day) ?? 0n) + cents);
    /** The first day an item stands below zero, when `out` leaves on `on`. */
    const below = (item, out = 0n, on = '') => {
        const changes = new Map(stockDays[item]);
        if (out)
            changes.set(on, (changes.get(on) ?? 0n) - out);
        let stands = 0n;
        for (const [day, cents] of [...changes].sort(([a], [b]) => a < b ? -1 : 1)) {
            stands += cents;
            if (stands < 0n)
                return day;
        }
        return null;
    };
    const counts = {};
    const count = (name) => {
        counts[name] = (counts[name] ?? 0) + 1;
    };
    const standing = () => added.filter((a) => !a.undone);
    /** A cost these goods would carry counts from a later day than now. */
    const tooEarly = (item) => standing().some((a) => a.day > now() &&
        a.parts.some((x) => x.line.item === item && x.stocked > 0n));
    const carries = (line) => standing().some((a) => a.parts.some((x) => x.line === line));
    const receive = async (item, quantity = BigInt(1 + pick(9)), cost = BigInt(1 + pick(99_999))) => {
        const { id, model } = items[item];
        const arrival = await g.arrive(id, String(quantity), decimal(cost), at());
        const line = model.receive(arrival.movement, quantity, cost, now());
        books.clearing -= line.cents;
        stock(item, now(), line.cents);
        const received = { item, model: line, arrival, day: now() };
        lines.push(received);
        return received;
    };
    const sell = async (item, quantity) => {
        const { id, model } = items[item];
        const slip = await p.take(id, String(quantity), at());
        const taken = model.take(quantity, now());
        books.sales += taken.cents;
        stock(item, now(), -taken.cents);
        slips.push({ slip, model: taken, item });
    };
    const billed = async (cents, day) => {
        const bill = {
            id: await c.bill(cents, day),
            total: BigInt(cents),
            left: BigInt(cents),
            day,
        };
        bills.push(bill);
        books.freight += BigInt(cents);
        books.owed -= BigInt(cents);
        return bill;
    };
    const addCost = async (bill, chosen, amount, split) => {
        const weights = chosen.map((l) => split === 'value' ? l.model.cents : l.model.quantity);
        if (weights.every((x) => x === 0n))
            return false;
        const shares = (0, stock_cost_model_js_1.modelSplit)(amount, weights);
        const day = [bill.day, ...chosen.map((l) => l.day)].sort().at(-1);
        const done = await c.add(bill.id, {
            amount: `${String(amount / 100n)}.${String(amount % 100n).padStart(2, '0')}`,
            split,
            receipts: [...chosen]
                .reverse()
                .map((l) => l.model.id)
                .join(','),
        });
        strict_1.default.equal(done.plan.date, day);
        const parts = chosen.map((line, i) => {
            const { model } = items[line.item];
            return {
                line,
                stocked: model.staying(line.model.id, shares[i]),
                place: model.events.length,
            };
        });
        for (const part of parts)
            items[part.line.item].model.cents += part.stocked;
        const stocked = parts.reduce((sum, x) => sum + x.stocked, 0n);
        books.sales += amount - stocked;
        books.freight -= amount;
        for (const part of parts)
            stock(part.line.item, day, part.stocked);
        bill.left -= amount;
        added.push({
            bill,
            id: done.id,
            amount,
            day,
            parts,
            undone: false,
        });
        return true;
    };
    for (const item of items.keys())
        await receive(item);
    /** Goods of one arrival leave again: some to the supplier, or all because it is void. */
    const leave = async (name, line, part, allowed, 
    /** Void: such an arrival keeps a cost added to it; goods sent back leave it on the rest. */
    whole, run) => {
        const { model } = items[line.item];
        const cents = model.leaving(line.model, part);
        const refusal = await run();
        if (!allowed ||
            tooEarly(line.item) ||
            (whole && carries(line)) ||
            !model.sound(model.onHand - part, model.cents - cents)) {
            strict_1.default.match(refusal ?? `${name} went through`, LEAVES);
            count(name + 'Refused');
            return true;
        }
        strict_1.default.equal(refusal, null, name);
        model.send(line.model, part, now());
        books.clearing += cents;
        stock(line.item, now(), -cents);
        return true;
    };
    let squeezed;
    const least = (a, b) => (a < b ? a : b);
    const steps = {
        day: async () => {
            if (clock === LAST)
                return false;
            clock += 1;
            // Dear goods on the day after a squeeze: from now on they hide what it left.
            const item = squeezed?.parts[0].line.item;
            if (item !== undefined && !squeezed.undone)
                await receive(item, 10n, BigInt(80_000 + pick(20_000)));
            return true;
        },
        receive: async () => {
            await receive(pick(items.length));
            return true;
        },
        sell: async () => {
            const item = pick(items.length);
            const { id, model } = items[item];
            if (model.onHand === 0n)
                return false;
            const quantity = BigInt(1 + pick(Number(model.onHand)));
            if (tooEarly(item)) {
                await strict_1.default.rejects(p.take(id, String(quantity), at()), /counts from/u);
                count('sellRefused');
                return true;
            }
            await sell(item, quantity);
            return true;
        },
        giveBack: async () => {
            const open = slips.filter((s) => s.model.back < s.model.quantity);
            const one = open[pick(open.length || 1)];
            if (!one)
                return false;
            const part = BigInt(1 + pick(Number(one.model.quantity - one.model.back)));
            await p.putBack(one.slip, String(part), at());
            const cents = items[one.item].model.putBack(one.model, part, now());
            books.sales -= cents;
            stock(one.item, now(), cents);
            return true;
        },
        sendBack: async () => {
            const open = lines.filter((l) => l.model.sent < l.model.quantity &&
                items[l.item].model.onHand > 0n);
            const line = open[pick(open.length || 1)];
            if (!line)
                return false;
            const most = least(line.model.quantity - line.model.sent, items[line.item].model.onHand);
            // Often all there is: that is where a cost could stay behind.
            const part = pick(2) ? most : BigInt(1 + pick(Number(most)));
            return leave('sendBack', line, part, true, false, () => g.sendBack(line.arrival, String(part), at()));
        },
        voidArrival: async () => {
            const open = lines.filter((l) => l.model.sent === 0n &&
                items[l.item].model.onHand >= l.model.quantity);
            const line = open[pick(open.length || 1)];
            if (!line)
                return false;
            const { model } = items[line.item];
            const place = model.events.findIndex((e) => e.kind === 'in' && e.line === line.model);
            return leave('voidArrival', line, line.model.quantity, !model.outSince(place), true, () => g.takeBack(line.arrival, at()));
        },
        voidBill: async () => {
            const bill = bills[pick(bills.length || 1)];
            if (!bill)
                return false;
            if (standing().some((a) => a.bill === bill)) {
                await strict_1.default.rejects(c.voidBill(bill.id), /sourceInUse/u);
                count('voidBillRefused');
                return true;
            }
            await c.voidBill(bill.id);
            books.freight -= bill.total;
            books.owed += bill.total;
            bills.splice(bills.indexOf(bill), 1);
            return true;
        },
        freight: async () => {
            let bill = bills.find((b) => b.left > 0n && pick(2) === 0);
            if (!bill) {
                const cents = 1 + pick(5000);
                // Before the goods, among them, and now and then ahead of them.
                const day = days[pick(3) === 0 ? clock + 1 + pick(2) : pick(clock + 1)];
                bill = await billed(cents, day);
            }
            const offered = lines.filter((l) => l.model.sent === 0n);
            const chosen = offered.filter(() => pick(3) === 0).slice(0, 5);
            if (!chosen.length) {
                const one = offered[pick(offered.length || 1)];
                if (!one)
                    return false;
                chosen.push(one);
            }
            const amount = BigInt(1 + pick(Number(bill.left)));
            const split = pick(2) ? 'value' : 'quantity';
            return addCost(bill, chosen, amount, split);
        },
        // Cheap goods with a dear freight, the dear goods beside them sent back: what stays is worth
        // little, and what comes later hides it. Only so does an undo leave a hole on a day gone by.
        squeeze: async () => {
            const item = pick(items.length);
            const { model } = items[item];
            if (tooEarly(item))
                return false;
            if (model.onHand > 0n)
                await sell(item, model.onHand);
            const cheap = await receive(item, 10n, BigInt(8_000 + pick(4_000)));
            const dear = await receive(item, 10n, BigInt(140_000 + pick(20_000)));
            await sell(item, 10n);
            const bill = await billed(9_000 + pick(2_000), now());
            await addCost(bill, [cheap], bill.left, 'value');
            squeezed = added.at(-1);
            const part = BigInt(7 + pick(2));
            return leave('sendBack', dear, part, true, false, () => g.sendBack(dear.arrival, String(part), at()));
        },
        undo: async () => {
            const live = standing();
            const one = squeezed && !squeezed.undone && pick(3) === 0
                ? squeezed
                : live[pick(live.length || 1)];
            if (!one)
                return false;
            const inStock = one.parts.filter((part) => part.stocked > 0n);
            /** What would leave of each item. */
            const leaves = new Map();
            for (const { line, stocked } of inStock)
                leaves.set(line.item, (leaves.get(line.item) ?? 0n) + stocked);
            const hurt = (day) => [...leaves].some(([item, out]) => below(item, out, day));
            if (inStock.some((part) => items[part.line.item].model.outSince(part.place))) {
                await strict_1.default.rejects(c.undo(one.bill.id, one.id), /stockLeftSince/u);
                count('undoRefused');
                return true;
            }
            const done = await c.undo(one.bill.id, one.id).then(({ plan }) => plan.date, (error) => error);
            if (typeof done !== 'string') {
                strict_1.default.match(done.message, /undoLeavesLess/u);
                strict_1.default.ok(hurt(one.day), 'refused, though it would hurt no item on any day');
                count('undoRefused');
                count([...leaves].some(([item, out]) => items[item].model.cents < out)
                    ? 'undoLeavesLessNow'
                    : 'undoLeavesLessBefore');
                return true;
            }
            const day = done;
            strict_1.default.ok(day >= one.day, 'dated before the cost');
            strict_1.default.ok(!hurt(day), `an undo of ${day} left an item below zero`);
            one.undone = true;
            const stocked = inStock.reduce((sum, x) => sum + x.stocked, 0n);
            for (const part of inStock)
                items[part.line.item].model.cents -= part.stocked;
            books.sales -= one.amount - stocked;
            books.freight += one.amount;
            for (const part of inStock)
                stock(part.line.item, day, -part.stocked);
            one.bill.left += one.amount;
            return true;
        },
    };
    const order = [
        'day',
        'receive',
        'receive',
        'receive',
        'sell',
        'sell',
        'sell',
        'giveBack',
        'giveBack',
        'sendBack',
        'sendBack',
        'voidArrival',
        'voidBill',
        'freight',
        'freight',
        'freight',
        'freight',
        'undo',
        'undo',
        'undo',
        'squeeze',
    ];
    /** The books against the model, item by item and day by day. */
    const holds = async (where) => {
        const total = items.reduce((sum, i) => sum + i.model.cents, 0n);
        const [balances, byDay] = await Promise.all([
            c.balances(),
            c.stockByDay(),
        ]);
        strict_1.default.deepEqual(balances, {
            stock: Number(total),
            sales: Number(books.sales),
            clearing: Number(books.clearing),
            freight: Number(books.freight),
            owed: Number(books.owed),
        }, where);
        const together = new Map();
        for (const [item, own] of stockDays.entries()) {
            strict_1.default.equal(below(item), null, `item ${String(item)} at ${where}`);
            for (const [day, cents] of own)
                together.set(day, (together.get(day) ?? 0n) + cents);
        }
        for (const [item, { id }] of items.entries())
            strict_1.default.ok((await c.lowestOf(id)) >= 0, `item ${String(item)} below zero in the books at ${where}`);
        strict_1.default.deepEqual(byDay, [...together]
            .filter(([, cents]) => cents !== 0n)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([day, cents]) => [day, String(cents)]), where);
        let stands = 0n;
        for (const [day, cents] of byDay) {
            stands += BigInt(cents);
            strict_1.default.ok(stands >= 0n, `stock below zero on ${day} at ${where}`);
        }
        await p.agrees(`at ${where}`);
    };
    for (let step = 1; step <= STEPS; step++) {
        // The days are spread over the run, never used up at its start.
        const due = FIRST + Math.floor(((LAST - FIRST + 1) * step) / STEPS);
        const name = clock < due && clock < LAST
            ? 'day'
            : order[1 + pick(order.length - 1)];
        if (!(await steps[name]()))
            continue;
        count(name);
        const where = `step ${String(step)} (${name}) of seed ${String(SEED)}`;
        await holds(where);
    }
    // Every item is sold out, a wrong arrival of it comes in and is void: what a later cost brought in
    // left with the goods, and the goods' own cents alone would stand below zero.
    for (const [item, { model }] of items.entries()) {
        if (tooEarly(item))
            continue;
        if (model.onHand > 0n)
            await sell(item, model.onHand);
        const wrong = await receive(item, 1n, 100n);
        const refused = counts.voidArrivalRefused;
        await leave('voidArrival', wrong, 1n, true, true, () => g.takeBack(wrong.arrival, at()));
        strict_1.default.equal(counts.voidArrivalRefused, refused);
        if (standing().some((a) => a.parts.some((x) => x.line.item === item && x.stocked > 0n)))
            count('wrongArrivalAfterCost');
        await holds(`the wrong arrival of item ${String(item)}`);
    }
    strict_1.default.ok(counts.wrongArrivalAfterCost, JSON.stringify(counts));
    for (const name of [
        ...new Set(order),
        'undoRefused',
        'sellRefused',
        'sendBackRefused',
        'voidArrivalRefused',
        'voidBillRefused',
    ])
        strict_1.default.ok((counts[name] ?? 0) > 1, `${name} hardly ran: ${JSON.stringify(counts)}`);
    // A hole on a day gone by that later goods hide was really met.
    strict_1.default.ok(counts.undoLeavesLessBefore, JSON.stringify(counts));
    // The value page reads the same cents, item by item.
    for (const { id, model } of items) {
        const page = (0, inventory_value_reader_js_1.inventoryValueReader)({ ...w, item: id });
        const cents = String(model.cents).padStart(3, '0');
        strict_1.default.equal((await page.shown())[0], model.onHand === 0n
            ? '0.00'
            : `CAD ${cents.slice(0, -2)}.${cents.slice(-2)}`);
        strict_1.default.match(await page.coverage(), /Includes the costs added/u);
    }
}, true, 'purchases'));
