"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-70 (estimate 614 s)
/**
 * ROLE-CHOICES-1, by clicking, from a blank company in the deployed processes:
 * the boxes on a role are closed and say so; opened by the installer, the owner
 * ticks one, reads what it opens, approves it and is told whom to give it to.
 * Nothing changes until then. The person then reads a customer whole and never
 * the cost of an item. The box taken off is gone at the person's next click.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const role_choices_journey_js_1 = require("../helpers/role-choices-journey.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const LIMIT = '4321';
const COST = '87.65';
const ROLE = {
    name: 'Counter clerk',
    permissions: ['Jobs read', 'Work lines read', 'legal_entity read'],
};
const NOT_SHOWN = /not shown to you/u;
(0, node_test_1.default)('a clerk sees customers whole only while the owner’s box is ticked and given', async (t) => {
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
            clock.mark('clerk at work');
            const sent = (0, role_choices_journey_js_1.everythingSent)(second);
            const closed = async (when) => {
                for (const address of [customer, item]) {
                    await w.visit(address);
                    const text = await w.text();
                    strict_1.default.doesNotMatch(text, /Customer A|Seal kit/u, when);
                }
            };
            await closed('without a box');
            await (0, role_choices_journey_js_1.boxesOpenedByName)({ f, o });
            const boxes = {
                ...ROLE,
                ticks: ['customers', 'items'],
                says: [
                    /Sees every customer and supplier \(contact\) of the business.*credit limit and credit hold/u,
                    /Sees every item, which all companies share.*Never the standard cost/u,
                ],
                changes: /Added to the current role: Sees customers and suppliers \(contacts\), the whole record\..*Nobody gains an added permission until an owner assigns this version\./u,
            };
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, boxes));
            await closed('the version is live but not given');
            // The page names who is waiting, and leads to the press.
            await o.home();
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            strict_1.default.match(await o.text(), /The role Counter clerk has a newer version that allows more\..*Terry Tech\. Give the role on Decisions/u);
            await o.press('Give the role on Decisions');
            await o.home();
            await assign();
            clock.mark('boxes given');
            // The page that lies open keeps its menu; the next one has the lists.
            await w.home();
            await w.sidebar('Customers and suppliers');
            await w.open('Customer A');
            strict_1.default.match(await w.text(), /4,?321/u, 'the customer is not whole');
            await w.sidebar('Items');
            await w.open('PART-AX19');
            strict_1.default.match(await w.text(), /Seal kit/u);
            strict_1.default.match(await w.text(), NOT_SHOWN);
            for (const html of sent)
                strict_1.default.doesNotMatch(html, /87\.65/u, 'a cost was sent');
            o.assertClean('for the owner');
            w.assertClean('for the clerk');
            clock.mark('read whole');
            await o.home();
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, {
                ...ROLE,
                ticks: ['items'],
                changes: /Removed from the current role: Sees customers and suppliers \(contacts\), the whole record\..*1 person who holds this role loses:/u,
            }));
            await w.visit(customer);
            strict_1.default.doesNotMatch(await w.text(), /Customer A|4,?321/u);
            await w.visit(item);
            strict_1.default.match(await w.text(), /Seal kit/u, 'the other box is gone too');
            clock.mark('box taken off');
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
                    '\nlast steps, clerk:\n' +
                    (theirs?.trace() ?? []).slice(-12).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
