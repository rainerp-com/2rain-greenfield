"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-260 (estimate 389 s)
/**
 * THREE-IN-ONE-1, one unit wanted by several records at once, in its own copy
 * of the configured company. This file records what happens TODAY:
 *  1. two jobs hold one unit and one gives it back: it stays in repair until
 *     the other job lets it go too (BOOKING-EDGES-1);
 *  2. a sales order cannot ship the booked unit (BOOKED-STOCK-1), and the
 *     customer who booked it is served.
 * When a fix joins, the part it closes goes red here and is rewritten.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const UNIT = 'Loader 1';
(0, node_test_1.default)('one unit, two jobs, a booking and a sale: what each record says today', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['sale', 'job']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        for (const [number, name] of [
            ['S-01', 'Supplier A'],
            ['C-01', 'Customer A'],
            ['O-01', 'Own fleet'],
        ])
            await (0, three_in_one_js_1.newParty)(o, number, name);
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Compact loader',
            quantity: '1',
            cost: '5000',
        });
        await (0, three_in_one_js_1.newFleetUnit)(o, UNIT, 'Compact loader');
        const approver = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Alex Approver',
            role: three_in_one_setup_js_1.APPROVER_ROLE.name,
            company,
        });
        await approver.home();
        const agreed = (0, three_in_one_js_1.twoDays)();
        const rental = {
            name: 'Rental 1',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 1', agreed),
        };
        await (0, three_in_one_js_1.agreeRental)(o, approver, rental);
        mark('company, stock, unit and an agreed rental');
        // 1. Two jobs take the same unit in; job A gives it back.
        const job = (name) => (0, three_in_one_js_1.newJob)(o, {
            name,
            customer: 'Own fleet',
            parts: '1',
            charge: '0',
            unit: UNIT,
        });
        const [jobA, jobB] = [await job('Job A'), await job('Job B')];
        await o.visit(jobA.address);
        await (0, three_in_one_js_1.move)(o, 'Take unit in');
        await o.visit(jobB.address);
        await o.press('Take unit in');
        strict_1.default.match(await o.text(), /Loader 1 was already In repair\. Confirming records that; it is not moved again\./u);
        await o.press('Confirm Take unit in');
        // BOOKING-EDGES-1: both have it now, so it stays until job B lets go.
        await o.visit(jobA.address);
        await o.press('Return unit to service');
        strict_1.default.match(await o.text(), /Loader 1 stays In repair: Jobs Job B still holds it\./u, 'job A gave back a unit that job B still has');
        await o.press('Confirm Return unit to service');
        await o.visit(jobB.address);
        strict_1.default.match(await o.text(), /Job B is Unit in repair\./u);
        await (0, three_in_one_js_1.move)(o, 'Return unit to service');
        await (0, three_in_one_js_1.bookSinceEarlier)(shop, UNIT, rental.address, agreed[1]);
        mark('two jobs had the unit; booked once both let it go');
        // 2. The booked unit is the only loader in stock: a sale cannot ship it.
        const stock = async () => {
            const { onHand, owed } = await (0, three_in_one_js_1.stockOf)(o, 'Compact loader');
            return [onHand, owed];
        };
        strict_1.default.deepEqual(await stock(), ['1', '0'], 'a booking moves no stock');
        await o.sidebar('Stock by item');
        strict_1.default.match(await o.text(), /Held by bookings/u);
        const sale = await (0, three_in_one_js_1.sell)(o, {
            name: 'Sale 1',
            item: 'Compact loader',
            quantity: '1',
            price: '9000',
        });
        await o.visit(sale);
        await (0, three_in_one_js_1.task)(o, 'Take order lines from stock');
        await o.press('Open order lines slip');
        await o.press('Take from stock');
        // The refusal is answered as one (422), which the watch would report.
        const refused = await shop.unwatched(async () => {
            o.stop();
            await o.press('Confirm Take from stock');
            const said = await o.text();
            await o.home();
            await o.watch();
            return said;
        });
        strict_1.default.match(refused, /This stock is booked, or is out with somebody on a booking, so it is not free to take\. Nothing was moved\./u);
        await o.visit(rental.address);
        await o.press('Hand over Fleet unit');
        await o.press('Review Hand over Fleet unit');
        await o.press('Confirm Hand over Fleet unit');
        strict_1.default.match(await o.text(), /Hand over Fleet unit: done/u);
        mark('the sale was refused and the booked unit handed over');
    }, { worker: true });
});
