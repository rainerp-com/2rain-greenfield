"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-465 (estimate 197 s)
/**
 * ROLE-CHOICES-1, by clicking: a clerk whose role sees customers, items and
 * locations writes a hire from beginning to end, which `proof-hire-staff`
 * shows is refused without the boxes: the customer chosen, the pump booked,
 * handed over and returned, charged and closed. The clerk opens the item too,
 * and never sees what it costs.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_staff_js_1 = require("../helpers/proof-hire-staff.js");
const role_choices_journey_js_1 = require("../helpers/role-choices-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
/** What a pump costs: bought at, and typed on the item. */
const COSTS = /4,?321\.98|4,?876\.54/u;
const LISTS = [
    ['Customers and suppliers', 'Alder'],
    ['Items', 'Water pump'],
    ['Locations', 'North depot'],
];
(0, node_test_1.default)('a clerk writes a hire from beginning to end and never sees what a pump costs', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { o } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PUMP', name: 'Water pump' });
        await o.sidebar('Items');
        await o.open('PUMP');
        const item = o.address();
        await o.press('Edit');
        await o.fill('Standard cost (CAD)', '4876.54');
        await o.press('Save');
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Alder');
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Water pump',
            quantity: '3',
            cost: '4321.98',
            receivedAt: () => Promise.resolve((0, three_in_one_js_1.daysAgo)(5)),
        });
        const create = async (who, list, fields) => {
            await who.sidebar(list);
            await who.press('New');
            for (const [label, value] of Object.entries(fields))
                await who.fill(label, value);
            await who.press('Save');
        };
        await create(o, 'Locations', {
            Code: 'OUT',
            Name: 'With customers',
            Type: 'Warehouse',
        });
        await create(o, 'Pumps', {
            Name: 'P-1',
            'Stock item': 'Water pump',
            'Kept at': 'North depot',
            'Out at': 'With customers',
        });
        // The rates are the owner's: published on a hire of their own.
        await create(o, 'Hires', {
            Name: 'Rates',
            Currency: 'CAD',
            Customer: 'Alder',
            'Starts at': (0, three_in_one_js_1.wall)(-60),
            'Ends at': (0, three_in_one_js_1.wall)(2 * 24 * 60),
        });
        await o.sidebar('Hires');
        await o.open('Rates');
        await o.press('Show prices');
        for (const [unit, price] of [
            ['per day', '90'],
            ['per week', '330'],
            ['per 4 weeks (28 days)', '840'],
        ])
            await o.fill(`Hire rate ${unit} (CAD)`, price);
        await o.fill('Hire rate applies from', '2026-01-01');
        await o.press('Review Hire rate price');
        await o.press('Confirm price');
        shop.mark('company');
        let sent = [];
        const clerk = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Casey Clerk',
            role: proof_hire_staff_js_1.HIRE_CLERK.name,
            company,
            onPage: (page) => (sent = (0, role_choices_journey_js_1.everythingSent)(page)),
        });
        await clerk.home();
        for (const [list, shown] of LISTS) {
            await clerk.sidebar(list);
            const text = await clerk.text();
            strict_1.default.ok(text.includes(shown), `${list}: ${text}`);
            strict_1.default.doesNotMatch(text, /Access denied/u, list);
        }
        await clerk.visit(item);
        strict_1.default.match(await clerk.text(), /Standard cost \(CAD\).*not shown to you/u);
        strict_1.default.ok(!(await clerk.offers('Edit')), 'a list box lets a clerk edit');
        shop.mark('clerk reads the lists');
        const until = (0, three_in_one_js_1.wall)(2 * 24 * 60);
        await create(clerk, 'Hires', {
            Name: 'Hire 1',
            Currency: 'CAD',
            Customer: 'Alder',
            'Starts at': (0, three_in_one_js_1.wall)(-60),
            'Ends at': until,
        });
        await clerk.sidebar('Hires');
        await clerk.open('Hire 1');
        const hire = clerk.address();
        strict_1.default.match(await clerk.text(), /Alder/u);
        await (0, three_in_one_js_1.move)(clerk, 'Agree');
        await (0, three_in_one_js_1.bookingClockBack)(shop, 1, async () => {
            await (0, three_in_one_js_1.task)(clerk, 'Hold Pump', {
                Start: (0, three_in_one_js_1.wall)(-30),
                End: until,
                'Which Pumps': 'P-1',
            });
            await (0, three_in_one_js_1.task)(clerk, 'Confirm Pump');
        });
        await clerk.visit(hire);
        strict_1.default.match(await (0, three_in_one_js_1.task)(clerk, 'Hand over Pump'), /Water pump.*North depot.*With customers/u);
        await (0, three_in_one_js_1.task)(clerk, 'Return Pump');
        await clerk.visit(hire);
        strict_1.default.match(await (0, three_in_one_js_1.task)(clerk, 'Generate charges'), /Total CAD 90\.00\./u);
        await clerk.visit(hire);
        await (0, three_in_one_js_1.move)(clerk, 'Close');
        shop.mark('hired, returned, charged and closed');
        strict_1.default.ok(sent.length > 10);
        for (const html of sent)
            strict_1.default.doesNotMatch(html, COSTS, 'the clerk was sent a cost');
        await o.visit(item);
        strict_1.default.match(await o.text(), /4,?876\.54/u, 'the owner sees it');
    }, {
        worker: true,
        initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)([
            ...three_in_one_setup_js_1.STEPS.slice(0, 2),
            ...proof_hire_stock_js_1.CHECK_STEPS,
            (0, three_in_one_setup_js_1.role)({ ...proof_hire_staff_js_1.HIRE_CLERK, ticks: ['customers', 'items', 'locations'] }),
        ]),
    });
});
