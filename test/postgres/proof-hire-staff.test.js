"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-492 (estimate 210 s)
/**
 * PROOF-1: SCENARIOS-HIRE.md S1, S14, S20, S28 and S29 on the signed-in pages,
 * done by ordinary staff: a clerk and a technician, each with the role the
 * owner would give (`proof-hire-staff.ts`), and by the owner only where one
 * of them is stopped. Every place where one is stopped is asserted in the
 * page's own words, so a cure turns this test over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_staff_js_1 = require("../helpers/proof-hire-staff.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const DENIED = /Access denied Current policy does not allow this data to be shown\.|You may not open [^.]+\. Ask who gives out roles here\./u;
const NO_STOCK = /You cannot see the item or the places this moves stock between, so it cannot be confirmed here\. Ask whoever manages roles\./u;
(0, node_test_1.default)('a clerk and a technician do the hire, as far as they may', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { o } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PUMP', name: 'Water pump' });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Alder');
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Water pump',
            quantity: '3',
            cost: '4000',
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
        for (const name of ['P-1', 'P-2', 'P-3'])
            await create(o, 'Pumps', {
                Name: name,
                'Stock item': 'Water pump',
                'Kept at': 'North depot',
                'Out at': 'With customers',
            });
        const until = (0, three_in_one_js_1.wall)(2 * 24 * 60);
        // Stopped 1: only the owner can write the hire (see below).
        await create(o, 'Hires', {
            Name: 'Hire 1',
            Currency: 'CAD',
            Customer: 'Alder',
            'Starts at': (0, three_in_one_js_1.wall)(-60),
            'Ends at': until,
        });
        await o.sidebar('Hires');
        await o.open('Hire 1');
        const hire = o.address();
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
        const clerk = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Casey Clerk',
            role: proof_hire_staff_js_1.HIRE_CLERK.name,
            company,
        });
        await clerk.home();
        const technician = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Toni Technician',
            role: proof_hire_staff_js_1.PUMP_TECHNICIAN.name,
            company,
            computer: '127.0.0.4',
        });
        await technician.home();
        shop.mark('clerk and technician');
        // "party read", "item read" and "location read" are in both roles.
        // The menu leaves out a list a person may not open (CLOSED-WORDS-1), so
        // each is opened by the address the owner has it at.
        for (const list of ['Customers and suppliers', 'Items', 'Locations']) {
            await o.sidebar(list);
            const address = o.address();
            for (const who of [clerk, technician]) {
                strict_1.default.equal(await who.hasSidebarEntry(list), false, `the menu names ${list}`);
                // Answered as a refusal (422) or as a page that shows nothing.
                await who
                    .refused(() => who.visit(address))
                    .catch((error) => {
                    if (!/the step was not refused/u.test(error.message))
                        throw error;
                });
                strict_1.default.match(await who.text(), DENIED, `${list} can be read now`);
                await who.home();
            }
        }
        await clerk.sidebar('Hires');
        await clerk.press('New');
        strict_1.default.match(await clerk.text(), /Relation choices unavailable/u, 'a clerk can choose a customer now');
        await clerk.visit(hire);
        strict_1.default.match(await clerk.text(), /Customer not shown to you/u);
        // What a clerk can do: agree, book, charge.
        await (0, three_in_one_js_1.move)(clerk, 'Agree');
        await (0, three_in_one_js_1.bookingClockBack)(shop, 1, async () => {
            await (0, three_in_one_js_1.task)(clerk, 'Hold Pump', {
                Start: (0, three_in_one_js_1.wall)(-30),
                End: until,
                'Which Pumps': 'P-1',
            });
            await (0, three_in_one_js_1.task)(clerk, 'Confirm Pump');
        });
        // The hand-over is on the page, and stops at its last step.
        const stopped = async (label) => {
            await clerk.visit(hire);
            await clerk.press(label);
            await clerk.press('Review ' + label);
            strict_1.default.match(await clerk.text(), NO_STOCK, `${label} works now`);
            strict_1.default.ok(!(await clerk.offers('Confirm ' + label)));
        };
        await stopped('Hand over Pump');
        await o.visit(hire);
        await (0, three_in_one_js_1.task)(o, 'Hand over Pump');
        await stopped('Return Pump');
        await o.visit(hire);
        await (0, three_in_one_js_1.task)(o, 'Return Pump');
        shop.mark('out and back');
        await clerk.visit(hire);
        strict_1.default.match(await (0, three_in_one_js_1.task)(clerk, 'Generate charges'), /Total CAD 90\.00\./u);
        await clerk.sidebar('Hire invoice');
        strict_1.default.match(await clerk.text(), /Customer is not shown to you/u);
        // The technician finishes the check the return opened; the pump is free.
        await technician.sidebar('Checks');
        await technician.openRow('Hire 1', 'Being checked');
        await (0, three_in_one_js_1.move)(technician, 'In order');
        await technician.sidebar('Pumps');
        strict_1.default.match(await technician.text(), /P-1 .*Available/u);
        // A clerk closes the hire.
        await clerk.visit(hire);
        await (0, three_in_one_js_1.move)(clerk, 'Close');
        shop.mark('billed, checked and closed');
    }, { worker: true, initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)(proof_hire_staff_js_1.STAFF_STEPS) });
});
