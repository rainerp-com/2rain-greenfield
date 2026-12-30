"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-444 (estimate 183 s)
/**
 * HIRE-CORRECT-1, clicked by the owner alone from a blank company, under the
 * rules of owner-clicks-rental.test.ts. Its application lets the dates of a
 * booking be changed and a hand-over be put right; the signed-in form offers
 * neither until each has a review of its own (BATCH-268). A booking ends a day
 * later than was agreed, and its record with it. The tool is handed over by mistake:
 * one button takes that back, with a reason, and it is handed over again.
 * Archive is refused on the record's own page while it is booked or out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
const installed_design_js_1 = require("../helpers/installed-design.js");
const owner_clicks_rental_designs_js_1 = require("../helpers/owner-clicks-rental-designs.js");
const index_js_1 = require("../../packages/customization/src/index.js");
/** The form's own draft with the two choices a signed-in owner may not make. */
const VISITS = {
    name: 'Visits',
    draft: (authored) => (0, index_js_1.draftBookedRecord)(authored, {
        label: 'Visit',
        customer: { target: 'northstar.app:entity.party', label: 'Customer' },
        booked: { newLabel: 'Tool' },
        dates: true,
        corrections: true,
    }),
};
const BOXES = [
    'The dates of a booking can be changed on its page',
    'A hand-over or return that was recorded wrongly can be put right on its page',
];
(0, node_test_1.default)('an owner alone makes a booking longer, and takes a hand-over back that never happened', owner_clicks_contract_js_1.JOURNEY_LIMIT, async (t) => {
    await (0, installed_design_js_1.withInstalled)([VISITS], (initial) => (0, owner_clicks_contract_js_1.visitCompany)(t, { designs: [], initial }, async ({ o, mark }) => {
        await (0, installed_design_js_1.notOffered)(o, owner_clicks_rental_designs_js_1.BOOKED_RECORD_DESIGN.section, BOXES);
        const { open, task } = (0, owner_clicks_contract_js_1.visitClicks)(o);
        await (0, owner_clicks_contract_js_1.clickCustomer)(o);
        await (0, owner_clicks_contract_js_1.clickTool)(o);
        const [ends, later] = [(0, owner_clicks_contract_js_1.wall)(2 * 24 * 60), (0, owner_clicks_contract_js_1.wall)(3 * 24 * 60)];
        await o.sidebar('Visit');
        await o.press('New');
        await o.fill('Name', owner_clicks_contract_js_1.VISIT);
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', owner_clicks_contract_js_1.CUSTOMER);
        await o.fill('Starts at', (0, owner_clicks_contract_js_1.wall)(-10));
        await o.fill('Ends at', ends);
        await o.press('Save');
        const opens = await (0, owner_clicks_contract_js_1.clickBooking)(o);
        mark('booked');
        // SMALL-FIXES-269: Archive is refused in words on the same page, with
        // the button that is the way out.
        const stays = async (why, wayOut) => {
            await open();
            await o.press('Archive');
            await o.pressRefused('Confirm Archive');
            const said = await o.text();
            strict_1.default.ok(said.includes(`${why} Nothing was changed.`), said);
            strict_1.default.equal(await o.heading(), owner_clicks_contract_js_1.VISIT, 'not the page of the record');
            strict_1.default.ok(await o.offers(wayOut), `the refused archive does not offer ${wayOut}`);
        };
        await stays('This record still has a booking. Cancel the booking first, then archive the record.', 'Cancel Tool');
        mark('not archived while booked');
        const longer = await task('Change dates of Tool', [['End', later]]);
        strict_1.default.ok(longer.includes(`“Ends at” of this Visit changes with it, to ${later.replace('T', ' ')}.`), longer);
        mark('longer');
        await opens();
        await task('Hand over Tool');
        const never = await task('Tool: it never happened', [
            ['Reason', 'The wrong one was pressed'],
        ]);
        for (const words of [
            `The hand-over of ${owner_clicks_contract_js_1.UNIT} on `,
            'never happened. No use of it is left on this Visit.',
            `${owner_clicks_contract_js_1.UNIT} can be handed over later`,
        ])
            strict_1.default.ok(never.includes(words), `${words} is not in: ${never}`);
        await open();
        strict_1.default.ok(await o.offers('Hand over Tool'), 'it cannot go out again');
        strict_1.default.ok(!(await o.offers('Tool: it never happened')), 'nothing is left to take back');
        await task('Hand over Tool');
        await open();
        strict_1.default.ok(await o.offers('Return Tool'));
        mark('taken back, and out again');
        await stays('What this record booked is still out. Return it first.', 'Return Tool');
        mark('not archived while out');
    }));
});
