"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-391 (estimate 146 s)
/**
 * STAFF-PICKERS-1. A signed-in owner of a blank company links a sign-in to a
 * contact and gives a company role in a real browser, choosing person, contact
 * and company by name, with two people and two contacts of the same name. No
 * ID is typed. Expected reds: test/evidence/STAFF-PICKERS-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const pilot_composition_root_js_1 = require("../../apps/api/src/pilot-composition-root.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const button = (page, name) => page.getByRole('button', {
    name,
    ...(typeof name === 'string' && { exact: true }),
});
(0, node_test_1.default)('an owner links a sign-in and gives a role by name, two of the same name told apart, and no ID is typed', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        // HELD-SESSION-2 (batch 253): what the pools that serve the running ERP were
        // opened with (the installer's own pools are done by now). An application that opens its main pool by itself loses the bound
        // on a wait without an error anywhere.
        const served = new Set();
        const connect = pg_1.default.Pool.prototype.connect;
        t.mock.method(pg_1.default.Pool.prototype, 'connect', function (...args) {
            served.add(this.options);
            return connect.apply(this, args);
        });
        const { realm: r, pool } = f;
        const staff = r.identityOrigin + '/staff';
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (0, owner_clicks_js_1.ownerClicks)(page, r.erpOrigin, r.identityOrigin);
            // Two contacts of one name, each a worker, and one that is not.
            const contacts = [];
            for (const [number, name, worker] of [
                ['W-01', 'Sam Lee', true],
                ['W-02', 'Sam Lee', true],
                ['C-01', 'Sam Leeds', false],
            ]) {
                await o.sidebar('Customers and suppliers');
                await o.press('New');
                await o.fill('Number', number);
                await o.fill('Name', name);
                await o.press('Save');
                await o.sidebar('Customers and suppliers');
                await o.openRow(number, name);
                contacts.push(o.record());
                if (worker) {
                    await button(page, 'Add role').click();
                    const task = page.locator('dialog[open]');
                    await task.getByLabel('Role').first().selectOption('Worker');
                    await task.getByRole('button', { name: 'Add role' }).click();
                    await page.getByText('Add role: done').first().waitFor();
                }
            }
            // Two people of one name, each on a passkey of their own.
            const people = [];
            for (let i = 0; i < 2; i++) {
                await page.goto(staff);
                await page.getByLabel('Staff name', { exact: true }).fill('Sam Lee');
                await page.getByLabel('Verified recovery contact').fill('attended');
                await button(page, 'Invite staff member').click();
                const link = await page.getByLabel('Enrollment link').inputValue();
                const said = await page.getByRole('status').first().innerText();
                const id = /Staff ID ([0-9a-f-]{36})/u.exec(said)?.[1];
                strict_1.default.ok(id, said);
                const context = await browser.newContext();
                const theirs = await context.newPage();
                theirs.setDefaultTimeout(15000);
                await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, theirs);
                await (0, staff_browser_sign_in_js_1.enroll)(theirs, f, link.split('#invite=')[1]);
                people.push({ id, page: theirs });
            }
            const [, second] = people;
            // Link: person by name, contact by name in the ERP, words, passkey.
            await page.goto(staff);
            // Names have an allowance of 30: one link takes three of it, not four.
            const asked = [];
            const listen = (req) => {
                const { pathname } = new URL(req.url());
                if (['/people', '/chosen', '/link-review'].includes(pathname))
                    asked.push(pathname);
            };
            page.on('request', listen);
            await page.getByLabel('Search people by name').fill('sam');
            await button(page, 'Find people by name').click();
            await button(page, /^Sam Lee · Staff ID /u)
                .first()
                .waitFor();
            strict_1.default.equal(await button(page, /^Sam Lee · Staff ID /u).count(), 2);
            await button(page, 'Sam Lee · Staff ID ' + second.id).click();
            await page
                .getByRole('link', { name: 'Choose the contact by name' })
                .click();
            await page.getByLabel('Search by name').fill('Sam');
            await button(page, 'Search').click();
            await page.waitForURL((url) => url.searchParams.get('search') === 'Sam');
            const rows = page.locator('[data-staff-name]');
            strict_1.default.equal(await rows.count(), 3);
            strict_1.default.match(await rows.filter({ hasText: 'Sam Leeds' }).innerText(), /Cannot be linked/u);
            strict_1.default.equal(await rows.filter({ hasText: 'Sam Leeds' }).getByRole('link').count(), 0);
            await rows.filter({ hasText: 'W-02' }).getByRole('link').click();
            const words = page.locator('#terms');
            await words.getByText(/^Link the sign-in of /u).waitFor();
            strict_1.default.equal((await words.innerText()).trim(), `Link the sign-in of Sam Lee (Staff ID ${second.id}) to the contact Sam Lee (W-02 · ID ${contacts[1]}).`);
            strict_1.default.equal(new URL(page.url()).hash, '');
            await button(page, 'Link record').click();
            await page.getByText('Record linked.').waitFor();
            page.off('request', listen);
            strict_1.default.deepEqual(asked, ['/people', '/chosen', '/link-review'], 'one link by name asked for names more often than it needs');
            strict_1.default.deepEqual((await pool.query('SELECT principal_id::text AS who,record_id::text AS record FROM platform.staff_record_links WHERE unlinked_at IS NULL')).rows, [{ who: second.id, record: contacts[1] }], 'another person or contact was linked than the words named');
            // The next task starts with no choice left over from this one.
            await page.goto(staff);
            strict_1.default.equal(await page.getByLabel('Staff ID', { exact: true }).inputValue(), '');
            strict_1.default.equal(await page.locator('[data-named]').innerText(), '');
            // Role: person, company and role by name; the words, then a passkey.
            await page.goto(r.identityOrigin + '/decisions');
            await page.getByLabel('Search people by name').fill('sam');
            await button(page, 'Find people for a company role').click();
            await button(page, 'Sam Lee · Staff ID ' + second.id).click();
            await page
                .getByRole('link', { name: 'Choose the company by name' })
                .click();
            const company = page.locator(`[data-staff-name="${f.company}"]`);
            const shown = await company.getByRole('link').innerText();
            await company.getByRole('link').click();
            await button(page, 'Admin').click();
            await button(page, 'Review terms').click();
            const sentence = page.locator('[data-words]');
            await sentence.waitFor();
            strict_1.default.equal(await sentence.innerText(), `Give Sam Lee (Staff ID ${second.id}) the role Admin in the company ${shown.split(' · ')[0]} (${shown.split(' · ').slice(1).join(' · ')} · ID ${f.company}).`);
            await button(page, 'Confirm with passkey').click();
            await page.getByText(/^Confirmed\. Decision reference /u).waitFor();
            await (0, staff_decisions_js_1.runDecisionVerifier)(f.review.verifier, r);
            strict_1.default.deepEqual((await pool.query('SELECT principal_id::text AS who,legal_entity_id::text AS company FROM platform.current_policy_memberships WHERE staff_company_assignment AND revoked_at IS NULL')).rows, [{ who: second.id, company: f.company }], 'the role went to another person or company than the words named');
            // Nobody found: the page says who is never listed.
            await page.goto(staff);
            await page.getByLabel('Search people by name').fill('olive');
            await button(page, 'Find people by name').click();
            await page
                .getByText(/The owner and full approvers are not listed/u)
                .waitFor();
            // The allowance is used up while a contact is being chosen: the page
            // says how long to wait, not that the choice is no longer good.
            const last = await page.evaluate(async () => {
                let status = 0;
                for (let i = 0; i < 30; i++)
                    status = (await fetch('/people', {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/json',
                            'x-erp-csrf': document.querySelector('meta[name=csrf]')
                                .content,
                        },
                        body: JSON.stringify({ search: 'x', after: '' }),
                    })).status;
                return status;
            });
            strict_1.default.equal(last, 403, 'the allowance was not used up');
            await page
                .getByRole('link', { name: 'Choose the contact by name' })
                .click();
            await page
                .locator('[data-staff-name]')
                .filter({ hasText: 'W-02' })
                .getByRole('link')
                .click();
            await page.waitForURL((url) => url.origin === r.identityOrigin);
            const said = page.getByRole('status').first();
            await said.getByText(/./u).first().waitFor();
            strict_1.default.match(await said.innerText(), /^Too many requests came from this network address\. Wait \d+ minutes?, then try again\.$/u, 'the wait was hidden behind another reason');
            // The other Sam, with no role, may read no contact: none is offered.
            const [first] = people;
            await (0, staff_browser_sign_in_js_1.signIn)(first.page, f);
            for (const kind of ['contact', 'company']) {
                const answer = await first.page.goto(r.erpOrigin + '/?staff-names=' + kind);
                strict_1.default.equal(answer?.status(), 403);
                strict_1.default.equal(await first.page.locator('[data-staff-name]').count(), 0);
            }
            const main = [...served].filter((pool) => pool.max === 6 &&
                String(pool.connectionString).includes('north_star_runtime'));
            strict_1.default.ok(main.length > 0, 'the main pool of the staff ERP never served');
            for (const pool of main)
                strict_1.default.equal(pool.lock_timeout, pilot_composition_root_js_1.STAFF_LOCK_WAIT_MILLISECONDS, 'the running staff ERP waits for a held row without end');
        }
        finally {
            await browser.close();
        }
    }, { blank: true, drafts: true });
});
