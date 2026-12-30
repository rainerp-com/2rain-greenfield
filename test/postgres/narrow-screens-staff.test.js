"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-304 (estimate 116 s)
/**
 * NARROW-SCREENS-1: signing in with a passkey, Today as a signed-in person,
 * Manage sign-in, Manage staff and Decisions, measured on a phone and a small
 * tablet by the same rules as the working pages.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const measure_narrow_js_1 = require("../../apps/web/test/browser/measure-narrow.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
(0, node_test_1.default)('signing in, staff and Decisions work on a phone and a small tablet', { timeout: 400_000 }, async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        const findings = [];
        try {
            const context = await browser.newContext(measure_narrow_js_1.NARROW_DEVICES[0]);
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, page);
            const see = (0, measure_narrow_js_1.narrowObserver)(page, findings);
            const { identityOrigin, erpOrigin } = f.realm;
            const both = async (name) => {
                for (const { viewport } of measure_narrow_js_1.NARROW_DEVICES) {
                    await page.setViewportSize(viewport);
                    await see(name);
                }
                await page.setViewportSize(measure_narrow_js_1.NARROW_DEVICES[0].viewport);
            };
            await page.goto(`${erpOrigin}/auth/signin`);
            await both('sign-in, first page');
            await page.goto(`${identityOrigin}/`);
            await both('sign-in, passkey');
            await page.goto(`${identityOrigin}/enroll`);
            await both('enrolling a passkey');
            await (0, staff_browser_sign_in_js_1.enroll)(page, f, f.invitation);
            await both('enrolled');
            await (0, staff_browser_sign_in_js_1.signIn)(page, f);
            await both('Today, signed in');
            await page.getByLabel('Account and diagnostics').tap();
            await both('account menu');
            for (const path of ['account', 'staff', 'decisions']) {
                await page.goto(`${identityOrigin}/${path}`);
                await both(path);
            }
            const listed = page.waitForResponse(`${identityOrigin}/choices`);
            await page
                .getByRole('button', { name: 'Find pending decisions' })
                .tap();
            strict_1.default.equal((await listed).status(), 200);
            await both('decisions, listed');
        }
        finally {
            await browser.close();
        }
        strict_1.default.deepEqual(findings, []);
    });
});
