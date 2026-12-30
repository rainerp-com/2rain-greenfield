"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listClicks = listClicks;
/**
 * SOURCES-MORE-1: a list over an engine as a person makes and changes it in
 * Customize, by clicking and nothing else.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
function listClicks(page, baseUrl) {
    const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
    const form = () => page.locator('[data-customize-form="savedView"]');
    /** Opens the form of one list from Customize, as a person finds it. */
    const setUp = async (list) => {
        await page.goto(`${baseUrl}/?customize`);
        const picker = page.locator('[data-customize-form="saveListView"]');
        await picker.evaluate((element) => {
            for (let at = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement)
                    at.open = true;
        });
        await picker.locator('select').selectOption({ label: list });
        await picker.getByRole('button', { name: 'Set up view' }).click();
        await form().waitFor();
    };
    const columns = async (...wanted) => {
        for (const box of await form()
            .locator('input[name^="view_hide_"]:not([disabled])')
            .all()) {
            const name = (await box.getAttribute('aria-label')).slice(5);
            await box.setChecked(!wanted.includes(name));
        }
        for (const [at, name] of wanted.entries())
            await form()
                .getByLabel(`Position of ${name}`, { exact: true })
                .fill(String(at + 1));
    };
    /** Drafts what stands in the form that is open, approves it, makes it live;
     * what the approver read. */
    const ship = async (draft = 'Draft view') => {
        await page.getByRole('button', { name: draft }).first().click();
        await page.waitForLoadState('load', { timeout: 180_000 });
        const review = await said();
        for (const step of ['Approve', 'Activate now']) {
            const button = page
                .getByRole('button', { name: step, exact: true })
                .first();
            await button.waitFor().catch(async () => {
                strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await button.click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
        }
        return review;
    };
    const fromMenu = async (name) => {
        await page.goto(baseUrl);
        await page.locator('nav[data-nav-memory] details').evaluateAll((groups) => {
            for (const group of groups)
                group.open = true;
        });
        await page
            .getByRole('navigation', { name: 'Release navigation' })
            .getByRole('link', { name, exact: true })
            .first()
            .click();
        await page.waitForLoadState('load');
    };
    const rows = async () => (await page.locator('tr[data-record-id]').allInnerTexts()).map((row) => row.replace(/\s+/gu, ' ').trim());
    const heads = async () => (await page.locator('main table thead th').allInnerTexts())
        // The rest is how it sorts, for a screen reader.
        .map((head) => head.split('\n')[0].trim())
        .filter(Boolean);
    return { said, form, setUp, columns, ship, fromMenu, rows, heads };
}
