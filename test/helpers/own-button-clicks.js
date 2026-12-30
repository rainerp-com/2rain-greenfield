"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.clicksAt = clicksAt;
/** BUTTON-ACTS-2: a person presses a company's own button in a browser: the
 * button by the words of the company, the form, the review, the yes. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
async function clicksAt(baseUrl, actor = 'manager') {
    const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {});
    const context = await browser.newContext({
        baseURL: baseUrl,
        viewport: { width: 1280, height: 900 },
    });
    await context.addCookies([
        { name: 'northstar-demo-actor', value: actor, url: baseUrl },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const main = page.locator('main');
    const text = async () => (await main.innerText()).replace(/\s+/gu, ' ');
    /** The company's buttons of that page, in the order they stand. */
    const buttons = async (at) => {
        await page.goto(at);
        await main.evaluate((whole) => {
            for (const one of whole.querySelectorAll('details'))
                one.open = true;
        });
        return (await page
            .locator('form:has(input[name="stepButton"]) button')
            .allInnerTexts()).map((one) => one.trim());
    };
    /** Reads the review; whatever stands there instead is told. */
    const reviewed = async () => {
        await main.getByRole('button', { name: 'Review', exact: true }).click();
        await page
            .locator('[data-step-review]')
            .waitFor()
            .catch(async () => strict_1.default.fail(`no review: ${await text()}`));
        return text();
    };
    return {
        page,
        text,
        buttons,
        reviewed,
        /** Presses the button and picks a record that is looked for by its name. */
        async choose(at, label, ask, { search, value }) {
            strict_1.default.ok((await buttons(at)).includes(label), `no button “${label}”`);
            await main.getByRole('button', { name: label, exact: true }).click();
            await page
                .locator(`[name^="search:${ask}"], [type="search"]`)
                .fill(search);
            await main.getByRole('button', { name: 'Search', exact: true }).click();
            const field = page.locator(`select[name="ask:${ask}"]`);
            await field
                .locator(`option[value="${value}"]`)
                .waitFor({ state: 'attached' });
            await field.selectOption(value);
        },
        /** The review is refused; why. */
        async refused() {
            await main.getByRole('button', { name: 'Review', exact: true }).click();
            await page.locator('[data-step-refused]').waitFor();
            return text();
        },
        /** Up to the review, and what stands on it. */
        async review(at, label, answers) {
            strict_1.default.ok((await buttons(at)).includes(label), `no button “${label}”`);
            await main.getByRole('button', { name: label, exact: true }).click();
            for (const [ask, value] of Object.entries(answers)) {
                const field = page.locator(`[name="ask:${ask}"]`);
                if ((await field.evaluate(({ tagName }) => tagName)) === 'SELECT')
                    await field.selectOption(value);
                else
                    await field.fill(value);
            }
            return reviewed();
        },
        /** The yes, by the company's word for it. */
        async yes(word) {
            await main.getByRole('button', { name: word, exact: true }).click();
            await page.locator('[data-step-done]').first().waitFor();
            return text();
        },
        close: () => browser.close(),
    };
}
