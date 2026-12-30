"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-870 (estimate 560 s)
/**
 * ROLE-SHARED-2, by clicking, in the deployed processes and the real sign-in:
 * the owner lets a counter clerk add customers, on the form as the company
 * arranged it, once that box is opened by its own name. The clerk adds Ruben
 * Oak, makes them a customer, gives them an address and chooses them on a job;
 * sees nothing of the owner's Tasks, and reads first that a name is there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const role_choices_journey_js_1 = require("../helpers/role-choices-journey.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const ROLE = {
    name: 'Counter clerk',
    permissions: [
        'Jobs read',
        'Jobs create',
        'Work lines read',
        'Work lines create',
        'legal_entity read',
    ],
};
(0, node_test_1.default)('a clerk adds a customer with the company’s own form, once the owner ticked it', async (t) => {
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
            clock.mark('job and role');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const company = o.record();
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['C-01', 'Customer A']]);
            // Every box but this one is opened by the ticks' own name.
            await (0, role_choices_journey_js_1.boxesOpenedByName)({ f, o });
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Staff role');
            strict_1.default.ok(!(await o.text()).includes(index_js_1.ROLE_CHOICE_LABELS.addParties));
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'rolePartiesAdd');
            await o.home();
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, {
                ...ROLE,
                ticks: ['customers', 'items', 'locations', 'addParties'],
                says: [
                    /Adds a customer or supplier \(contact\) for the company where the person holds the role/u,
                    /Never the credit limit, the hold/u,
                ],
            }));
            clock.mark('role');
            const { token, staffId } = await (0, owner_clicks_repair_js_1.inviteStaff)(page, f, 'Casey Counter');
            const context = await (await (0, staff_browser_sign_in_js_1.secondComputer)(f)).newContext();
            const second = await context.newPage();
            second.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, second);
            await (0, staff_browser_sign_in_js_1.enroll)(second, f, token);
            await (0, staff_browser_sign_in_js_1.signIn)(second, f);
            await (0, owner_clicks_repair_js_1.giveRole)(page, f, {
                staffId,
                person: 'Casey Counter',
                company,
                role: ROLE.name,
            });
            const w = (theirs = (0, owner_clicks_js_1.ownerClicks)(second, realm.erpOrigin, realm.identityOrigin));
            await w.watch();
            clock.mark('clerk at work');
            await w.home();
            await w.sidebar('Customers and suppliers');
            await w.press('New');
            const form = await w.text();
            strict_1.default.match(form, /For /u);
            strict_1.default.doesNotMatch(form, /Credit limit|Payment terms|Tax code/iu);
            await w.fill('Number', 'C-77');
            await w.fill('Name', 'Ruben Oak');
            await w.press('Save');
            const added = await w.text();
            strict_1.default.match(added, /Ruben Oak/u);
            for (const task of [
                'Set credit limit',
                'Put on credit hold',
                'Release credit hold',
                'Set default salesperson',
                'Set default tax code',
            ])
                strict_1.default.ok(!added.includes(task), task);
            await w.taskWindow('Add role', { Role: 'Customer' });
            await w.taskWindow('Add ship-to address', {
                'Address label': 'Yard',
                'Street address': '4 Mill Road',
                City: 'Calder',
                'Postal code': 'A1A 1A1',
                Country: 'Canada',
            });
            strict_1.default.match(await w.text(), /4 Mill Road/u);
            clock.mark('added');
            await w.sidebar('Jobs');
            await w.press('New');
            await w.fill('Name', 'Job 1');
            await w.fill('Currency', 'CAD');
            await w.choose('Location', 'North', 'North depot');
            await w.choose('Customer', 'Ruben', 'Ruben Oak');
            await w.fill('Line 1 description', 'Seals');
            await w.fill('Line 1 quantity', '1');
            await w.fill('Line 1 charge', '10');
            await w.choose('Line 1 product', 'Seal', 'Seal kit');
            await w.press('Save draft');
            strict_1.default.equal(await w.heading(), 'Job 1');
            strict_1.default.match(await w.text(), /Ruben Oak/u);
            // The same name once more: read first, then saved all the same.
            await w.sidebar('Customers and suppliers');
            await w.press('New');
            await w.fill('Number', 'C-78');
            await w.fill('Name', 'RUBEN  OAK Inc.');
            await w.refused(() => w.press('Save'));
            strict_1.default.match(await w.text(), /Ruben Oak \(C-77\)/u);
            await w.press('Save');
            strict_1.default.match(await w.text(), /RUBEN {1,2}OAK Inc\./u);
            w.assertClean('for the clerk');
            clock.mark('used');
            // Hers alone is corrected; the box taken off is gone at the next click.
            await w.sidebar('Customers and suppliers');
            await w.open('Ruben Oak');
            await w.press('Edit');
            await w.fill('Name', 'Ruben Oakes');
            await w.press('Save');
            strict_1.default.match(await w.text(), /Ruben Oakes/u);
            await o.home();
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, {
                ...ROLE,
                ticks: ['customers', 'items', 'locations'],
                changes: /May add customers and suppliers/u,
            }));
            await w.sidebar('Customers and suppliers');
            strict_1.default.ok(!(await w.buttons()).includes('New'));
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
