"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-96 (estimate 561 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
const owner_clicks_deposit_js_1 = require("../helpers/owner-clicks-deposit.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
// BOOKED-STAGES-1, stock: a contracted record's tool goes out and comes back,
// by the owner alone in a blank company. The form is clicked with stock and
// no document, and the two designs that put a unit in stock. Stock follows the
// tool, its value does not move, and the record cannot be closed while the
// tool is booked. What is done by a fixture:
// test/helpers/owner-clicks-contract.ts.
const [HOME, OUT] = ['North depot', 'Out with customers'];
(0, node_test_1.default)('an owner alone hands a contracted unit of stock out and takes it back', owner_clicks_contract_js_1.JOURNEY_LIMIT, async (t) => {
    await (0, owner_clicks_contract_js_1.visitCompany)(t, {
        designs: [
            owner_clicks_contract_js_1.VISIT_STOCK_DESIGN,
            ...owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS.filter((design) => design.kind === 'record'),
        ],
        // Close while the tool is booked.
        refused: { owner: 1 },
    }, async ({ f, o, mark }) => {
        // ---- The books, stock accounts last; one unit bought into stock.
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
        strict_1.default.match(await o.text(), /Receive stock complete\./u);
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
        const { approve, open, task } = (0, owner_clicks_contract_js_1.visitClicks)(o);
        await (0, owner_clicks_contract_js_1.clickQuote)(o);
        await approve('Alone here; price checked');
        await (0, owner_clicks_contract_js_1.clickMove)(o, 'Contract');
        mark('contracted');
        // ---- Booked, out and back; stock follows, its value does not move.
        const places = async () => {
            await o.sidebar('Stock by location');
            return Object.fromEntries((await o.table()).rows.map((row) => [row[2], row[3]]));
        };
        const opened = await (0, owner_clicks_contract_js_1.clickBooking)(o);
        await open();
        await o.press('Close');
        await o.press('Confirm Close');
        strict_1.default.match(await o.text(), /Close cannot go ahead while this record has an open booking: Tool \(confirmed\)\./u, 'closed while the tool was booked');
        await opened();
        strict_1.default.match(await task('Hand over Tool'), new RegExp(`1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`, 'u'));
        strict_1.default.deepEqual(await places(), { NORTH: '0', OUT: '1' });
        strict_1.default.match(await task('Return Tool'), new RegExp(`1 EA of Seal kit moves from ${OUT} to ${HOME}\\.`, 'u'));
        strict_1.default.deepEqual(await places(), { NORTH: '1', OUT: '0' }, 'the unit is not back in stock');
        await (0, owner_clicks_contract_js_1.clickMove)(o, 'Close');
        mark('booked, out, back and closed');
        // ---- The books on the page (it says "Balanced"), then storage: the
        // tool went out and came back, and its value did not move.
        strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), [
            ['1200', 'Inventory', '4.00', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '4.00'],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-400',
            inventory_asset: '400',
        });
        strict_1.default.deepEqual((await (0, owner_clicks_journey_js_1.stockMovements)(f)).map((m) => m.quantity).sort(), ['-1', '-1', '1', '1', '1']);
    });
});
