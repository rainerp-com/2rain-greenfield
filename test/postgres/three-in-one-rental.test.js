"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-228 (estimate 409 s)
/**
 * THREE-IN-ONE-1, rental: in its own copy of the configured company, a quote
 * is approved by the person whose role is named for it and by nobody else, a
 * unit that is stock is booked, a deposit is held, the unit goes out and
 * comes back, its time and one fee are billed once, and the deposit pays the
 * invoice with the rest given back. No clock is changed here, so the unit is
 * out for less than an hour; longer rentals are in `three-in-one-rates`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const UNIT = 'Loader 1';
(0, node_test_1.default)('the same company rents a unit out and back, billed once, its deposit used and given back', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        let approverPage;
        let clerkPage;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        for (const [number, name] of [
            ['S-01', 'Supplier A'],
            ['C-01', 'Customer A'],
        ])
            await (0, three_in_one_js_1.newParty)(o, number, name);
        const loaders = await (0, three_in_one_js_1.buy)(o, {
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
            onPage: (page) => (approverPage = page),
        });
        await approver.home();
        const clerk = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Casey Clerk',
            role: three_in_one_setup_js_1.CLERK_ROLE.name,
            company,
            computer: '127.0.0.4',
            onPage: (page) => (clerkPage = page),
        });
        await clerk.home();
        mark('company, stock, unit, approver and clerk');
        // PLACE FOR CONTRACT-DRAFT-1 / SIGNED-MOVE-1: the customer signs the
        // quote here, and the signature makes the move. Until they join, a
        // person presses Agree once the named role has approved.
        const agreed = (0, three_in_one_js_1.twoDays)();
        const first = {
            name: 'Rental 1',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 1', agreed),
        };
        await (0, three_in_one_js_1.publishRentalPrices)(o);
        // While the request waits, only the named role is offered Approve: not
        // the owner, who asked and holds every permission, and not a person
        // with the approver's very permissions in another role.
        await (0, three_in_one_js_1.agreeRental)(o, approver, first, async () => {
            await clerk.sidebar('Rental orders');
            await clerk.open(first.name);
            strict_1.default.ok(!(await clerk.offers('Approve')), 'somebody without the named role could approve');
            await o.visit(first.address);
            strict_1.default.match(await o.text(), /Waiting for Alex Approver to decide\./u);
            strict_1.default.ok(!(await o.offers('Approve')), 'the owner could approve');
            // The same decision sent without the button is refused as well.
            await approver.sidebar('Rental orders');
            await approver.open(first.name);
            const approval = await approverPage
                .locator('input[name=approvalId]')
                .first()
                .inputValue();
            const refused = await shop.unwatched(async () => {
                clerk.stop();
                await Promise.all([
                    clerkPage.waitForEvent('load'),
                    clerkPage.evaluate((approvalId) => {
                        const form = document.createElement('form');
                        form.method = 'post';
                        form.action = '/?recordApprovals';
                        for (const [name, value] of Object.entries({
                            // Their own page's token: the form is truly theirs.
                            _csrf: document.querySelector('input[name=_csrf]')
                                ?.value ?? '',
                            approvalId,
                            reason: 'Not mine to say',
                            decision: 'APPROVED',
                        })) {
                            const input = document.createElement('input');
                            input.name = name;
                            input.value = value;
                            form.append(input);
                        }
                        document.body.append(form);
                        form.submit();
                    }, approval),
                ]);
                return clerkPage.locator('body').innerText();
            });
            strict_1.default.match(refused, /This request is no longer available to you\./u);
            await o.visit(first.address);
            strict_1.default.match(await o.text(), /Waiting for Alex Approver to decide\./u);
        });
        const opens = await (0, three_in_one_js_1.bookUnit)(o, UNIT, first.address, agreed[1]);
        await (0, three_in_one_js_1.takeDeposit)(shop, first.name, '300', 'RCPT-000001');
        mark('quoted, approved, booked, deposit held');
        await (0, three_in_one_js_1.handOver)(o, first.address, opens);
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, 'Compact loader')).value, 'CAD 5000.00');
        await o.visit(first.address);
        strict_1.default.match(await o.text(), /CAD 300\.00 still held for this record/u);
        await (0, three_in_one_js_1.task)(o, 'Return Fleet unit');
        mark('out and back');
        // One started hour at 25 and the fee once; a second press adds nothing.
        // PLACE FOR BOOKED-STAGES-1: billing by stage of the booking.
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Generate charges'), 
        // BOOKING-EDGES-1 (N5): out and back, beside the agreed time.
        /Total CAD 50\.00\. .*\(agreed \S+ \S+\)/u, 'the rental was not billed for the time it was out');
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Generate charges'), /Nothing new to charge\./u, 'the same rental was charged twice');
        const invoice = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        strict_1.default.equal(invoice.rows[0].at(-2), '50.00');
        // The deposit in one press: released, its hold voided, 50 used on the
        // invoice (CREDIT-PART-1). Then the CAD 250 left is given back.
        await (0, three_in_one_js_1.useDeposit)(o, `${invoice.called} · CAD 50.00`, '50.00');
        await (0, three_in_one_js_1.money)(o, 'Customer refunds', {
            name: 'Deposit back',
            customer: 'Customer A',
            amount: '250',
        });
        await (0, three_in_one_js_1.issueFrom)(o, page, 'Deposit in · RCPT-000001');
        await o.visit(first.address);
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('billed, deposit used and given back');
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, 'Compact loader')).onHand, '1');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1010', 'Bank', '0.00', '250.00'],
            ['1050', 'Undeposited funds', '300.00', '0.00'],
            ['1200', 'Inventory', '5000.00', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '5000.00'],
            ['4000', 'Revenue', '0.00', '50.00'],
        ]);
        const [received, ...moves] = await (0, owner_clicks_journey_js_1.stockMovements)(f);
        strict_1.default.deepEqual(received, {
            record: loaders,
            quantity: '1',
            value: '5000',
        });
        // Out and back: four moves of one unit, and no value on any of them.
        strict_1.default.deepEqual(moves.map((m) => [m.quantity, m.value]).sort(), [
            ['-1', null],
            ['-1', null],
            ['1', null],
            ['1', null],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-500000',
            cash: '-25000',
            inventory_asset: '500000',
            other_current_liability: '0',
            receivable: '0',
            revenue: '-5000',
            undeposited_funds: '30000',
        });
        mark('books and stock agree');
    }, { worker: true });
});
