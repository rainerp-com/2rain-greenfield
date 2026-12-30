"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-147 (estimate 480 s)
/**
 * HIRE-FAULTS-2, clicked by the owner alone from a blank company, under the
 * rules of owner-clicks-rental.test.ts: a tool that is stock is handed over,
 * "it never happened" takes that back, the booked hours end, and the same page
 * records the hand-over with the time it really took place. Its application
 * lets a hand-over be put right; the signed-in form does not offer that yet
 * (BATCH-268). No clock is moved: the hours are a few minutes and the test
 * waits for their end.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const installed_design_js_1 = require("../helpers/installed-design.js");
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const [HOME, OUT] = ['North depot', 'Out with customers'];
const entity = (name) => `northstar.app:entity.${name}`;
const product = { label: 'Product', target: entity('item') };
/** What puts one unit in stock, as the Builder's own form drafts it. */
const SUPPLY = [
    {
        name: 'Source requests',
        draft: (authored) => (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Source requests', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Requested',
            columns: [
                { label: 'Unit', format: 'shortCode' },
                { label: 'Unit rate', format: 'exactDecimal' },
                { label: 'Amount', format: 'money' },
            ],
            headerReference: { label: 'Supplier', target: entity('party') },
            reference: product,
            stock: 'supply',
        }),
    },
    {
        name: 'Arrivals',
        draft: (authored) => (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Arrivals', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Arrived',
            headerReference: {
                label: 'Source',
                target: entity('custom_source_requests'),
            },
            reference: product,
            stock: 'receiveAgainstSupplyWithCost',
        }),
    },
];
const VISITS = {
    name: 'Visits',
    draft: (authored) => (0, index_js_1.draftBookedRecord)(authored, {
        label: 'Visit',
        customer: { target: 'northstar.app:entity.party', label: 'Customer' },
        booked: { newLabel: 'Tool' },
        stock: {
            itemLink: 'Stock item',
            homeLink: 'Kept at',
            outLink: 'Out at',
        },
        corrections: true,
    }),
};
(0, node_test_1.default)('an owner alone records a hand-over again that was taken back, after the booked hours are over', owner_clicks_contract_js_1.JOURNEY_LIMIT, async (t) => {
    await (0, installed_design_js_1.withInstalled)([...SUPPLY, VISITS], (initial) => (0, owner_clicks_contract_js_1.visitCompany)(t, {
        designs: [],
        initial,
    }, async ({ o, mark }) => {
        await (0, owner_clicks_contract_js_1.clickBooks)(o);
        const [receiving, chosen] = (0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Arrivals)');
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', receiving, chosen);
        await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [
            ['S-01', 'Supplier A'],
            ['C-01', owner_clicks_contract_js_1.CUSTOMER],
        ]);
        await (0, owner_clicks_journey_js_1.clickSupply)(o, {
            request: 'Request 1',
            line: 'First request line',
            quantity: '1',
            rate: '4',
            amount: '4',
            arrival: 'First delivery',
            cost: '4',
            receivedDaysAgo: 5,
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'OUT');
        await o.fill('Name', OUT);
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
        await (0, owner_clicks_contract_js_1.clickTool)(o, [
            ['Stock item', 'Seal kit'],
            ['Kept at', HOME],
            ['Out at', OUT],
        ]);
        mark('books and one unit in stock');
        const places = async () => {
            await o.sidebar('Stock by location');
            return Object.fromEntries((await o.table()).rows.map((row) => [row[2], row[3]]));
        };
        const until = async (time) => {
            while ((0, owner_clicks_contract_js_1.wall)(0) < time)
                await new Promise((resolve) => setTimeout(resolve, 1000));
        };
        const { open, task } = (0, owner_clicks_contract_js_1.visitClicks)(o);
        const [opens, ends] = [(0, owner_clicks_contract_js_1.wall)(2), (0, owner_clicks_contract_js_1.wall)(5)];
        await o.sidebar('Visit');
        await o.press('New');
        await o.fill('Name', owner_clicks_contract_js_1.VISIT);
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', owner_clicks_contract_js_1.CUSTOMER);
        await o.fill('Starts at', opens);
        await o.fill('Ends at', ends);
        await o.press('Save');
        await task('Hold Tool', [
            ['Start', opens],
            ['End', ends],
            ['Which Tool', owner_clicks_contract_js_1.UNIT],
        ]);
        await task('Confirm Tool');
        await until(opens);
        await task('Hand over Tool');
        strict_1.default.deepEqual(await places(), { NORTH: '0', OUT: '1' });
        await task('Tool: it never happened', [
            ['Reason', 'The wrong one was pressed'],
        ]);
        strict_1.default.deepEqual(await places(), { NORTH: '1', OUT: '0' });
        mark('out, and taken back');
        await until(ends);
        await open();
        strict_1.default.ok(await o.offers('Hand over Tool'), 'it cannot be recorded any more');
        strict_1.default.match(await task('Hand over Tool', [
            ['When it was handed over', opens],
            ['Note', 'It did leave'],
        ]), new RegExp(`1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`, 'u'));
        strict_1.default.deepEqual(await places(), { NORTH: '0', OUT: '1' });
        await task('Return Tool');
        strict_1.default.deepEqual(await places(), { NORTH: '1', OUT: '0' });
        mark('out again with its real time, and back');
    }));
});
