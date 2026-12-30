"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-525 (estimate 258 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// BOOKED-STAGES-1, clicked by the owner alone from a blank company, under the
// rules of owner-clicks-rental.test.ts: one form of Customize, with every new
// box used, makes a record that books a unit of stock, has stages with an
// approval, carries named amounts and has a contract to sign. The staff worker rebuilds and admits
// that one change, the owner approves it on Decisions, and it goes live. A
// record is then a Quote: no Hold is offered on it, and Approve asks for an
// approval. What the stages refuse and allow is booked-stages.test.ts.
const DESIGN = {
    name: 'Tool',
    title: 'Tool and Visit: new record types and 16 more changes',
    section: 'New record with a booked period',
    button: 'Preview booking record',
    fields: [
        ['Booking record name', 'Visit'],
        ['Customer record type', 'Party'],
        ['Customer link name', 'Customer'],
        ['Name of what is booked', 'Tool'],
        ['Stages', 'Quote, approval, contract, close'],
        ['Amount 1 name (optional)', 'Agreed price'],
        ['Amount 2 name (optional)', 'Deposit'],
        ['Stock', 'Hand over and Return move one unit of stock'],
        [
            'Document to sign',
            'Contract waits until the customer has signed a document',
        ],
        ['Document name', 'Service agreement'],
        ['Text printed under the name', 'We provide what is named here.'],
        [
            'Fields to print, one name on each line',
            'Name\nCurrency\nStarts at\nEnds at\nAgreed price',
        ],
        ['The document’s number, printed at the top', 'Name'],
        [
            'The customer signs as, such as Customer for a private person or Authorized representative for a company',
            'Customer',
        ],
        ['Consent title', 'Service agreement consent'],
        [
            'What the customer agrees to when signing, in your own words (20 to 4000 characters)',
            'I agree to the terms of this service agreement.',
        ],
    ],
    says: [
        'Each of the Visit can also carry these amounts, in its own currency: Agreed price, Deposit.',
        'Tool can be held, confirmed or moved only while the record is Contracted.',
        'The customer signs as “Customer”.',
        'Contract is refused until Customer signature is signed on a document made from the record as it is then.',
        'Hand over moves one from the first place to the second, and Return moves it back.',
    ],
};
(0, node_test_1.default)('an owner alone clicks one record with stock, stages and amounts, and its quote cannot be booked', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let clicks;
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            clock.mark('sign-in and warehouse');
            const title = await (0, owner_clicks_designs_js_1.clickFormDesign)(o, DESIGN);
            await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
            await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
            await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, 'Visit');
            strict_1.default.ok(await o.hasSidebarEntry('Tool'));
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 1);
            clock.mark('design');
            await o.sidebar('Customers and suppliers');
            await o.press('New');
            await o.fill('Number', 'C-01');
            await o.fill('Name', 'Customer A');
            await o.press('Save');
            await o.sidebar('Visit');
            await o.press('New');
            await o.fill('Name', 'First visit');
            await o.fill('Currency', 'CAD');
            await o.fill('Customer', 'Customer A');
            await o.fill('Starts at', '2027-03-01T09:00');
            await o.fill('Ends at', '2027-03-03T09:00');
            await o.fill('Agreed price', '45.00');
            await o.fill('Deposit', '300.00');
            await o.press('Save');
            await o.sidebar('Visit');
            await o.open('First visit');
            const shown = await o.text();
            strict_1.default.match(shown, /Quote/u);
            strict_1.default.match(shown, /300\.00/u);
            for (const absent of ['Hold Tool', 'Contract', 'Close'])
                strict_1.default.ok(!(await o.offers(absent)), 'a quote offers ' + absent);
            await o.press('Approve');
            strict_1.default.equal(await o.heading(), 'Approve needs an approval');
            clock.mark('quote');
            o.assertClean('during the booked record');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            onErpRequest: ({ method, path }) => {
                requests.push({ method, path });
            },
        });
    }
    catch (error) {
        t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
        if (error instanceof Error)
            error.message +=
                '\nphases so far: ' +
                    JSON.stringify(clock.seconds) +
                    '\nlast clicked steps:\n' +
                    (clicks?.trace() ?? []).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
