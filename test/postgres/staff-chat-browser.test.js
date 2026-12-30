"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-305 (estimate 119 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_chat_client_js_1 = require("../helpers/staff-chat-client.js");
(0, node_test_1.default)('a signed-in owner opens the panel in a browser, presses Yes on a change and signs out', async () => {
    const script = (0, staff_chat_client_js_1.scriptedChat)();
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        script.on(f.review.runtime);
        await (0, staff_chat_client_js_1.setLimit)(f, 1_000_000_000);
        await (0, staff_chat_client_js_1.setChat)(f, true);
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const blocked = [];
            page.on('console', (message) => {
                if (/Content Security Policy/u.test(message.text()))
                    blocked.push(message.text());
            });
            await page.goto(f.realm.erpOrigin + (0, staff_builder_preview_js_1.previewPaths)(f).record);
            await page.getByRole('button', { name: 'Assistant' }).click();
            const panel = page.locator('[data-assistant-panel]');
            await panel
                .getByText('are sent to the AI provider this company uses')
                .waitFor();
            strict_1.default.equal(await panel.locator('[data-assistant-employee]').isVisible(), false);
            script.say(() => ({
                toolCalls: [
                    {
                        name: 'erp_query',
                        input: {
                            queryId: 'location_get',
                            arguments: { recordId: f.locationId },
                        },
                    },
                ],
            }), () => ({
                toolCalls: [
                    {
                        name: 'erp_plan',
                        input: {
                            intents: [
                                {
                                    operationId: 'location_update',
                                    target: f.locationId,
                                    patch: { name: 'Clicked yard' },
                                },
                            ],
                        },
                    },
                ],
            }), () => ({ text: 'It is renamed.' }));
            await panel
                .getByLabel('Ask the assistant')
                .fill('Rename this location');
            await panel.getByRole('button', { name: 'Send' }).click();
            await panel.getByText('This needs your yes before it runs:').waitFor();
            await panel.getByText('"Clicked yard"').waitFor();
            await panel.getByRole('button', { name: 'Yes, do it' }).click();
            await panel.getByText('It is renamed.').waitFor();
            await page.reload();
            await page.getByText('Clicked yard').first().waitFor();
            await panel.getByText('It is renamed.').waitFor();
            strict_1.default.deepEqual(blocked, [], 'the page blocked its own panel');
            // LINES-AT-ONCE-1: a long list of reasons is all there: the first of
            // them at once, the others when the person opens them.
            const card = {
                type: 'plan',
                planId: 'made-up',
                digest: 'made-up',
                reasons: ['The first reason.'],
                more: ['The second reason.', 'The third reason.'],
                steps: [{ text: 'A made-up step', target: 'a record', inputs: [] }],
            };
            const asks = (url) => url.searchParams.get('assistant') === 'ask';
            await page.route(asks, (route) => route.fulfill({
                contentType: 'application/x-ndjson',
                body: JSON.stringify(card) + '\n',
            }));
            await panel.getByLabel('Ask the assistant').fill('A long one');
            await panel.getByRole('button', { name: 'Send' }).click();
            await panel.getByText('The first reason.').waitFor();
            const third = panel.getByText('The third reason.');
            strict_1.default.equal(await third.isVisible(), false);
            await panel.getByText('And 2 more').click();
            await third.waitFor();
            await page.unroute(asks);
            await page.locator('.shell-account > summary').click();
            await page
                .getByRole('button', { name: 'Sign out', exact: true })
                .click();
            await page
                .getByRole('button', { name: 'Continue to staff sign-in' })
                .waitFor();
            strict_1.default.equal(await panel.count(), 0);
        }
        finally {
            await browser.close();
        }
    }, { drafts: true, sticky: () => true, chat: script.chat });
});
