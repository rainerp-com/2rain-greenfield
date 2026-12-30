"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-101 (estimate 551 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// SHARED-NAMES-1: the technician's day of owner-clicks-repair, only the part
// about names. An owner alone, from a blank company, makes a job, a product
// with a standard cost, a customer with a credit limit, and a technician's
// role. The technician sees no customer and no part. The owner makes a new
// version of the role with the box ticked, approves it and assigns it: the
// technician reads both by name, prepares the parts slip without the owner,
// and still sees neither the limit nor the cost. The owner takes the box off:
// the names are gone at the technician's next click.
//
// The costed take of the slip is not part of this: what it shows a technician
// is the owner's open choice (REPAIR-EDGES-1).
const LIMIT = '4321';
const COST = '87.65';
const ROLE = {
    name: owner_clicks_repair_js_1.TECHNICIAN.name,
    permissions: [
        'Jobs read',
        'Work lines read',
        'Take work lines from stock on Jobs',
        'Take and put back work lines on Jobs',
        'Jobs work lines slip read',
        'Lines read (Jobs work lines slip)',
        'legal_entity read',
        'item read',
        'location read',
        'party read',
    ],
};
const NOT_SHOWN = /not shown to you/u;
(0, node_test_1.default)('a technician sees customers and parts by name only while the owner’s box is ticked', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    let clicks;
    let theirs;
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            const goLive = async (title, entry) => {
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, entry);
            };
            // Goods come in at a cost first; only then can a job take them at one.
            for (const design of owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS) {
                strict_1.default.ok(design.kind === 'record');
                await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design), design.entry);
            }
            await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, owner_clicks_repair_js_1.JOB_PLAIN), 'Jobs');
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, ROLE));
            clock.mark('job and role');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const company = o.record();
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['C-01', 'Customer A']]);
            await o.fill('Credit limit', LIMIT);
            await o.press('Save');
            await o.sidebar('Items');
            await o.open('PART-AX19');
            const item = o.address();
            await o.press('Edit');
            await o.fill('Standard cost (CAD)', COST);
            await o.press('Save');
            await o.sidebar('Customers and suppliers');
            await o.open('Customer A');
            const customer = o.address();
            strict_1.default.match(await o.text(), /4,?321/u, 'the owner set no limit');
            await o.sidebar('Jobs');
            await o.press('New');
            await o.fill('Name', 'Job 1');
            await o.fill('Currency', 'CAD');
            await o.choose('Location', 'North', 'North depot');
            await o.choose('Customer', 'Customer', 'Customer A');
            await o.fill('Line 1 description', 'Replace the seals');
            await o.fill('Line 1 quantity', '3');
            await o.fill('Line 1 charge', '45');
            await o.choose('Line 1 product', 'Seal', 'Seal kit');
            await o.press('Save draft');
            await o.press('Open');
            await o.press('Confirm Open');
            const job = o.address();
            clock.mark('job opened');
            const { token, staffId } = await (0, owner_clicks_repair_js_1.inviteStaff)(page, f, 'Terry Tech');
            const context = await (await (0, staff_browser_sign_in_js_1.secondComputer)(f)).newContext();
            const second = await context.newPage();
            second.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, second);
            await (0, staff_browser_sign_in_js_1.enroll)(second, f, token);
            await (0, staff_browser_sign_in_js_1.signIn)(second, f);
            const assign = () => (0, owner_clicks_repair_js_1.giveRole)(page, f, {
                staffId,
                person: 'Terry Tech',
                company,
                role: ROLE.name,
            });
            await assign();
            const w = (theirs = (0, owner_clicks_js_1.ownerClicks)(second, realm.erpOrigin, realm.identityOrigin));
            clock.mark('technician at work');
            /** What the job's list and page say to the technician now. */
            const jobAsSeen = async () => {
                await w.home();
                await w.sidebar('Jobs');
                const list = await w.text();
                await w.open('Job 1');
                return { list, page: await w.text() };
            };
            const hidden = async (when) => {
                const { list, page: shown } = await jobAsSeen();
                for (const text of [list, shown]) {
                    strict_1.default.match(text, NOT_SHOWN, when);
                    strict_1.default.doesNotMatch(text, /Customer A|Seal kit|North depot/u, when + ': ' + text);
                }
            };
            await hidden('without the box');
            // The new version: ticked, read, approved. Nobody has it yet.
            await o.home();
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, {
                ...ROLE,
                names: /Access change: Sees the name and the code or number .*also the names of your other companies' customers and suppliers.* Every other field stays hidden: credit limits/u,
                changes: /Added to the current role: the names every company shares\..*Nobody gains an added permission until an owner assigns this version\./u,
            }));
            await hidden('the version is live but not assigned');
            await assign();
            clock.mark('names given');
            const named = await jobAsSeen();
            t.diagnostic('technician job list: ' + named.list);
            t.diagnostic('technician job page: ' + named.page);
            strict_1.default.match(named.list, /Customer A/u);
            strict_1.default.match(named.page, /Customer A/u);
            strict_1.default.match(named.page, /Seal kit/u);
            strict_1.default.doesNotMatch(named.page, NOT_SHOWN);
            // The parts slip, prepared by the technician alone.
            await w.press('Take work lines from stock');
            await w.press('Review Take work lines from stock');
            await w.press('Confirm Take work lines from stock');
            strict_1.default.match(await w.text(), /Take work lines from stock: done/u);
            await w.press('Back to order');
            await w.press('Open work lines slip');
            const slip = await w.text();
            t.diagnostic('technician slip: ' + slip);
            strict_1.default.match(slip, /Seal kit/u);
            strict_1.default.match(slip, /North depot/u);
            clock.mark('slip prepared');
            // The shared pages: names, and nothing of the rest.
            for (const [entry, shown] of [
                ['Items', 'Seal kit'],
                ['Customers and suppliers', 'Customer A'],
                ['Locations', 'North depot'],
            ]) {
                await w.sidebar(entry);
                const text = await w.text();
                strict_1.default.ok(text.includes(shown), entry + ': ' + text);
                strict_1.default.match(text, NOT_SHOWN, entry);
                strict_1.default.doesNotMatch(text, /4,?321|87\.65/u, entry);
            }
            for (const [address, shown] of [
                [customer, 'Customer A'],
                [item, 'Seal kit'],
            ]) {
                await w.visit(address);
                const text = await w.text();
                strict_1.default.ok(text.includes(shown), text);
                strict_1.default.match(text, /Credit limit not shown to you|Standard cost \(CAD\) not shown to you/iu);
                strict_1.default.doesNotMatch(await second.content(), /4,?321|87\.65/u);
            }
            o.assertClean('for the owner');
            w.assertClean('for the technician');
            clock.mark('shared pages');
            // The box off again: live, the names go at the next click.
            await o.home();
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, {
                ...ROLE,
                changes: /Removed from the current role: the names every company shares\..*1 person who holds this role loses:/u,
            }));
            await w.visit(job);
            const after = await w.text();
            strict_1.default.match(after, NOT_SHOWN);
            strict_1.default.doesNotMatch(after, /Customer A|Seal kit|North depot/u);
            await hidden('after the box was taken off');
            clock.mark('names taken away');
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            clientAddresses: true,
            debts,
        });
    }
    catch (error) {
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
        if (error instanceof Error)
            error.message +=
                '\nlast steps, owner:\n' +
                    (clicks?.trace() ?? []).slice(-12).join('\n') +
                    '\nlast steps, technician:\n' +
                    (theirs?.trace() ?? []).slice(-12).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
