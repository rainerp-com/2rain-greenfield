"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-617 (estimate 130 s)
/**
 * SOLE-GIVER-1 by clicking, with a real passkey in a real browser: the owner,
 * alone, gives themself the role that corrects time; another role is refused
 * with the way out; once a second person can give rights the owner is refused,
 * and that person reads what the owner gave themself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const sole_giver_fixture_js_1 = require("../helpers/sole-giver-fixture.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
(0, node_test_1.default)('the owner alone gives themself Correct time by clicking, and the next person who can give rights reads it', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { identityOrigin } = f.realm;
        strict_1.default.ok(f.review);
        const { verifier } = f.review;
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const status = (on) => on.locator('p[role=status]');
            const says = (on, words) => status(on).filter({ hasText: words }).waitFor();
            /** Chooses a role for oneself and presses Review terms. */
            const choose = async (role) => {
                await page.goto(identityOrigin + '/decisions');
                await page
                    .getByLabel('Company ID for a company-scoped decision')
                    .fill(f.company);
                await page
                    .getByRole('button', { name: 'Give myself a role to correct time' })
                    .click();
                await page.getByRole('button', { name: role, exact: true }).click();
                await page.getByRole('button', { name: 'Review terms' }).click();
            };
            const confirm = async (on) => {
                await on
                    .getByRole('button', { name: 'Confirm with passkey' })
                    .click();
                await says(on, /^Confirmed\. Decision reference/u);
                strict_1.default.ok((await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, f.realm)).some((row) => row.status === 'recorded'));
            };
            await choose(sole_giver_fixture_js_1.FIXES_AND_READS);
            await says(page, /^Not given\. You can give yourself only a role that holds the right to correct time and nothing else/u);
            strict_1.default.ok(await page
                .getByRole('button', { name: 'Confirm with passkey' })
                .isDisabled());
            await choose(sole_giver_fixture_js_1.FIXES_VISITS);
            const words = await page.locator('[data-words]').innerText();
            strict_1.default.match(words, /^Give yourself, Pilot owner \(Staff ID /u);
            strict_1.default.match(words, /You are the only one who can give rights here\. This is written in the history\.$/u);
            await confirm(page);
            const line = /^Pilot owner \(Staff ID .*\) gave themself the role Fixes visit time in the company with ID .* at \d{4}-.*Z, while nobody else could give rights there\. They still hold it\.$/u;
            for (const where of ['/decisions', '/staff']) {
                await page.goto(identityOrigin + where);
                strict_1.default.match(await page.locator('[data-self-given]').innerText(), line);
            }
            // A second person, invited, enrolled and named by the owner.
            await page
                .getByLabel('Staff name', { exact: true })
                .fill('Second person');
            await page
                .getByLabel('Verified recovery contact')
                .fill('attended handoff');
            await page.getByRole('button', { name: 'Invite staff member' }).click();
            const link = await page.getByLabel('Enrollment link').inputValue();
            const context = await browser.newContext();
            const other = await context.newPage();
            other.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, other);
            await (0, staff_browser_sign_in_js_1.enroll)(other, f, link.split('#invite=')[1]);
            await (0, staff_browser_sign_in_js_1.signIn)(other, f);
            await other.goto(identityOrigin + '/decisions');
            strict_1.default.equal(await other.locator('[data-self-given]').count(), 0);
            strict_1.default.equal(await other
                .getByRole('button', { name: 'Give myself a role to correct time' })
                .count(), 0);
            await page.goto(identityOrigin + '/decisions');
            await page
                .getByRole('button', { name: 'Find people for a company role' })
                .click();
            await page.getByRole('button', { name: /^Second person · / }).click();
            await page
                .getByLabel('Company ID for a company-scoped decision')
                .fill(f.company);
            await page
                .getByRole('button', { name: 'Find company staff roles' })
                .click();
            await page.getByRole('button', { name: 'Admin', exact: true }).click();
            await page.getByRole('button', { name: 'Review terms' }).click();
            await page.locator('[data-words]').waitFor();
            await confirm(page);
            await other.goto(identityOrigin + '/decisions');
            strict_1.default.match(await other.locator('[data-self-given]').innerText(), line);
            await choose(sole_giver_fixture_js_1.FIXES_VISITS);
            await says(page, /^Not given\. Someone else can give rights in this company, so ask them to give you this role\./u);
        }
        finally {
            await browser.close();
        }
    }, { drafts: true, initial: (0, sole_giver_fixture_js_1.soleGiverApplication)() });
});
