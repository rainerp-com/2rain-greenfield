import '../../../../test/helpers/use-orders-design.js';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE, startComposedApplication, } from '../../../api/src/composition-root.js';
import { lastToolResult, scriptedModel, } from '../../../../packages/operations-agent/src/index.js';
import { withEphemeralPostgres } from '../../../../test/helpers/postgres.js';
import { choosesKinds, kindChoice } from './drafting-kind-choice.js';
import { openNavigationGroups } from './navigation.js';
/** The nth record id the first `erp_query` returned in the conversation. */
function queriedRecord(conversation, index = 0) {
    for (const entry of conversation)
        if (entry.role === 'tool')
            for (const result of entry.results) {
                const content = JSON.parse(result.content);
                if (content.records?.[index])
                    return content.records[index].recordId;
            }
    throw new Error('no record was queried');
}
const firstQueriedRecord = (conversation) => queriedRecord(conversation);
const archivePlan = (index) => (conversation) => ({
    toolCalls: [
        {
            name: 'erp_plan',
            input: {
                intents: [
                    {
                        operationId: 'party_archive',
                        target: queriedRecord(conversation, index),
                    },
                ],
            },
        },
    ],
});
/**
 * The assistant panel (AGENT-3 slices 2 and 3) with the scripted model only:
 * no key and no provider in CI. A read answers with a plain table. A
 * reversible in-app write runs at once and shows "Did: ..." with Undo and a
 * link to the record. AI-BASE-1: nothing asks by itself any more. Where the
 * company set a limit that asks, a write shows its plan and runs only after
 * "Yes, do it". Undo takes the latest change back, verified.
 */
test('the assistant panel answers, acts then offers Undo, and asks before a consequential write', async ({ page, }) => {
    test.setTimeout(300_000);
    const model = scriptedModel([
        // Turn 1: a read.
        () => ({
            toolCalls: [
                {
                    name: 'erp_query',
                    input: { queryId: 'party_list', arguments: {} },
                },
            ],
        }),
        () => ({
            text: 'Here is what I found:\n\n| Customer | Number |\n|---|---|\n| Lethbridge Millwork | P-2016 |',
        }),
        // Turn 2: one master edit runs immediately.
        (conversation) => ({
            toolCalls: [
                {
                    name: 'erp_plan',
                    input: {
                        intents: [
                            {
                                operationId: 'party_update',
                                target: firstQueriedRecord(conversation),
                                patch: { name: 'Panel Test Customer' },
                            },
                        ],
                    },
                },
            ],
        }),
        (conversation) => ({
            toolCalls: [
                {
                    name: 'erp_execute',
                    input: {
                        planId: String(lastToolResult(conversation).planId),
                        executionIdempotencyKey: 'panel-browser-1',
                    },
                },
            ],
        }),
        (conversation) => ({
            toolCalls: [
                {
                    name: 'erp_verify',
                    input: {
                        operationSessionId: String(lastToolResult(conversation).operationSessionId),
                    },
                },
            ],
        }),
        () => ({ text: 'Done: I renamed the contact **P-7701**.' }),
        // Turn 3: the company wants the person's yes.
        (conversation) => ({
            toolCalls: [
                {
                    name: 'erp_plan',
                    input: {
                        intents: [
                            {
                                operationId: 'party_archive',
                                target: firstQueriedRecord(conversation),
                            },
                        ],
                    },
                },
            ],
        }),
        (conversation) => {
            expect(lastToolResult(conversation).verification).toMatchObject({
                verified: true,
            });
            return { text: 'Archived.' };
        },
        // Turn 4 (X2): a typed "Okay, don't ship it" declines the plan; the
        // words go to the assistant with that, in one go (AI-BASE-1).
        archivePlan(1),
        () => ({ text: 'Noted: nothing will be shipped.' }),
        // Turn 6 (X3): a card left by Stop goes dead.
        archivePlan(2),
        () => ({
            toolCalls: [
                { name: 'erp_plan', input: { intents: [{ kind: 'customization' }] } },
            ],
        }),
    ]);
    await withEphemeralPostgres('assistant-panel-browser', async ({ connection, pool }) => {
        const application = await startComposedApplication({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            port: 0,
            tenantSlug: 'assistant-panel-browser',
            assistantModel: () => Promise.resolve(model),
            draftingProvider: async () => ({
                modelId: 'scripted-draft',
                next: async (request) => {
                    expect(request.signal).toBeDefined();
                    expect(request.maxOutputTokens).toBeGreaterThan(0);
                    // DRAFT-BUDGET-1: the first stage chooses kinds from the catalog.
                    if (choosesKinds(request))
                        return {
                            ...kindChoice([{ kind: 'saveWorkflow' }]),
                            stop: 'tools',
                            usage: {
                                inputTokens: 0,
                                cacheReadTokens: 0,
                                cacheWriteTokens: 0,
                                outputTokens: 0,
                            },
                        };
                    return {
                        text: '',
                        stop: 'tools',
                        toolCalls: [
                            {
                                id: 'd',
                                name: 'draft_customization',
                                input: {
                                    kind: 'unsupported',
                                    missingCapability: 'workflow automation',
                                },
                            },
                        ],
                        usage: {
                            inputTokens: 10000,
                            cacheReadTokens: 0,
                            cacheWriteTokens: 0,
                            outputTokens: 0,
                        },
                    };
                },
            }),
        });
        try {
            page.setDefaultTimeout(20_000);
            await page.goto(application.baseUrl);
            const panel = page.locator('[data-assistant-panel]');
            await expect(panel).toBeHidden();
            await page.locator('[data-assistant-toggle]').click();
            await expect(panel).toBeVisible();
            const say = async (text) => {
                await panel.locator('textarea').fill(text);
                await panel.getByRole('button', { name: 'Send' }).click();
            };
            const reply = (index) => panel.locator('[data-assistant-reply]').nth(index);
            await say('Find our customers');
            await expect(reply(0).locator('table td').first()).toHaveText('Lethbridge Millwork');
            // X16: no spend line under a reply; the foot shows spend only once
            // it is not zero (the scripted model costs nothing).
            await expect(reply(0)).not.toContainText('USD');
            await expect(panel.locator('[data-assistant-spend]')).toBeHidden();
            await expect(panel.locator('[data-assistant-status]')).toBeHidden();
            await say('Rename the first contact Panel Test Customer');
            await expect(reply(1)).toContainText('Done: I renamed the contact');
            await expect(panel.locator('[data-assistant-plan]')).toHaveCount(0);
            const did = reply(1).locator('[data-assistant-did]');
            // X16: the record's role and name, never "party"; the Did row links
            // the record and there is no separate "Changed" line.
            await expect(did).toContainText('changed record Panel Test Customer.');
            await expect(reply(1)).not.toContainText('Changed:');
            const link = did.locator('a', { hasText: 'Open' });
            const href = await link.getAttribute('href');
            expect(href).toContain('record=');
            // Open the edited record and verify its new name on its own page.
            const opened = await page.context().newPage();
            await opened.goto(`${application.baseUrl}${href}`);
            await expect(opened.locator('main')).toContainText('Panel Test Customer');
            await link.click();
            await expect(panel).toBeVisible();
            await expect(reply(0).locator('table')).toContainText('Lethbridge Millwork');
            await expect(did.locator('[data-assistant-undo]')).toBeEnabled();
            // Undo restores the previous name on the same record.
            await did.locator('[data-assistant-undo]').click();
            await expect(did).toContainText('Undid: changed record Panel Test Customer (checked)');
            await opened.reload();
            await expect(opened.locator('main')).not.toContainText('Panel Test Customer');
            await expect(opened.locator('main')).toContainText('P-1001');
            // The company wants to be asked from here on. (There is no page for
            // limits yet; an owner sets one with `agent_limit_add`.)
            await pool.query(`INSERT INTO platform.agent_limits(tenant_id,environment_id,company_id,how,only_alone,added_by)
           SELECT e.tenant_id,e.id,$1,'ask',false,gen_random_uuid()
             FROM platform.environments e JOIN platform.tenants t ON t.id=e.tenant_id
            WHERE t.slug='assistant-panel-browser'`, [COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId]);
            await say('Archive the first customer');
            const plan = panel.locator('[data-assistant-plan]');
            // X16: P-1001, the first party listed, holds no role in the demo
            // seed, so it is "this record", never "party" (a customer reads
            // "this customer": test/agent/business-map.test.ts X16).
            await expect(plan).toContainText('Archives this record (it leaves the lists; nothing is deleted)');
            await expect(plan).not.toContainText(/party/iu);
            // X9: the yes names the company the page proved.
            await expect(plan.locator('p.assistant-muted').first()).toHaveText(/^In \S.*\.$/u);
            await expect(plan).toContainText('Your company wants a person to say yes to this.');
            await expect(panel.locator('[data-assistant-status]')).toBeVisible();
            // LOOK-1: the panel in the Ledger look, wide and phone, light and
            // dark -- a reply's table, a change with Undo, a plan awaiting yes.
            await page.reload();
            await expect(plan.locator('[data-assistant-yes]')).toBeEnabled();
            await shootAssistant(page);
            await page.route('**/?assistant=decide', (route) => route.abort(), {
                times: 1,
            });
            await plan.locator('[data-assistant-yes]').click();
            await expect(plan).toContainText('Try again');
            await expect(plan.locator('[data-assistant-yes]')).toBeEnabled();
            await plan.locator('[data-assistant-yes]').click();
            await expect(reply(2)).toContainText('Archived.');
            // X2: words that are not a whole yes decline and are sent on.
            await say('Archive the second customer');
            const second = panel.locator('[data-assistant-plan]').nth(1);
            await expect(second.locator('[data-assistant-yes]')).toBeEnabled();
            // Replay the old click handler while the new card is pending and inspect its actual request.
            const stale = page.waitForRequest((request) => request.url().endsWith('?assistant=decide'));
            await plan.first().evaluate((card) => {
                card.removeAttribute('data-assistant-settled');
                card.querySelector('button').dispatchEvent(new Event('click'));
            });
            expect((await stale).postDataJSON().planId).toBe(await plan.first().getAttribute('data-assistant-plan'));
            await expect(second.locator('[data-assistant-yes]')).toBeEnabled();
            await say("Okay, don't ship it");
            await expect(second).toContainText('Not done.');
            await expect(reply(3)).toContainText('Noted: nothing will be shipped.');
            // X3: Stop while a card waits leaves that card dead, so it can never
            // answer for a later plan.
            await say('Archive the third customer');
            const third = panel.locator('[data-assistant-plan]').nth(2);
            await expect(third.locator('[data-assistant-yes]')).toBeEnabled();
            await panel.locator('[data-assistant-stop]').click();
            await expect(third.locator('[data-assistant-yes]')).toBeDisabled();
            await expect(third.locator('[data-assistant-no]')).toBeDisabled();
            await say('Add a custom workflow');
            await expect(panel.locator('[data-assistant-stop-reason="handoff"]')).toContainText('could not be drafted');
            await expect(panel.locator('[data-assistant-spend]')).toContainText('USD 0.04');
            // A talk with an AI employee is still one conversation, as it is at
            // the real sign-in: no list, and it waits for its answer.
            await page.route('**/?assistant=employees', (route) => route.fulfill({ json: { employees: [{ id: 'e', name: 'Helper' }] } }));
            await page.reload();
            await panel
                .getByRole('combobox', { name: 'Who does the work' })
                .selectOption('e');
            await expect(panel.locator('[data-assistant-log]')).toBeEmpty();
            await expect(panel.getByRole('button', { name: 'Tasks' })).toBeHidden();
            // A timed-out card settles while the host is still composing its answer.
            // Feed those stream events separately to observe the client between them.
            const finishEvent = await page.evaluateHandle(() => {
                const original = window.fetch;
                let complete;
                window.fetch = (...args) => {
                    if (!String(args[0]).includes('assistant=ask'))
                        return original(...args);
                    window.fetch = original;
                    const encoder = new TextEncoder();
                    return Promise.resolve(new Response(new ReadableStream({
                        start(controller) {
                            const emit = (value) => controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'));
                            emit({
                                type: 'plan',
                                planId: 'timed-out-card',
                                digest: 'd',
                                steps: [
                                    {
                                        text: 'Edit order',
                                        inputs: [
                                            {
                                                field: 'notes',
                                                type: 'text',
                                                value: '"Received · freight: 100"',
                                            },
                                        ],
                                    },
                                    {
                                        text: 'Edit order',
                                        inputs: [
                                            {
                                                field: 'notes',
                                                type: 'text',
                                                value: '"Received"',
                                            },
                                            { field: 'freight', type: 'decimal', value: '100' },
                                        ],
                                    },
                                    {
                                        text: 'Place order',
                                        // BATCH-254: figures read as label and value.
                                        review: {
                                            columns: ['Item', 'Amount'],
                                            rows: [['Frame bolt', 'CAD 7.50']],
                                        },
                                        inputs: [
                                            {
                                                field: 'supplier reference',
                                                type: 'clear',
                                                value: 'clears',
                                            },
                                        ],
                                    },
                                ],
                            });
                            emit({
                                type: 'decided',
                                planId: 'timed-out-card',
                                approved: false,
                            });
                            complete = () => {
                                emit({
                                    type: 'error',
                                    message: 'The model stopped after writing.',
                                    changes: [
                                        {
                                            changeId: 'saved-receipt',
                                            summary: 'archived the order',
                                            undoable: false,
                                        },
                                    ],
                                });
                                controller.close();
                            };
                        },
                    })));
                };
                return () => complete();
            });
            await say('Prepare another plan');
            const timedOut = panel.locator('[data-assistant-plan="timed-out-card"]');
            const steps = timedOut.locator('li');
            await expect(steps.nth(0).locator('strong')).toHaveText(['notes']);
            await expect(steps.nth(0).locator('code')).toHaveText('"Received · freight: 100"');
            await expect(steps.nth(1).locator('strong')).toHaveText([
                'notes',
                'freight',
            ]);
            await expect(steps.nth(1).locator('code')).toHaveText([
                '"Received"',
                '100',
            ]);
            await expect(steps.nth(2)).toContainText('supplier reference clears');
            const figures = steps.nth(2).locator('td');
            await expect(figures).toHaveText(['Frame bolt', 'CAD 7.50']);
            expect(await figures.evaluateAll((cells) => cells.map((cell) => [
                getComputedStyle(cell, '::before').content,
                cell.scrollWidth <= cell.clientWidth,
            ])), 'a figure on the assistant card has no name beside it').toEqual([
                ['"Item"', true],
                ['"Amount"', true],
            ]);
            await expect(timedOut).toContainText('Not done.');
            const input = panel.locator('textarea');
            await input.fill('My next request');
            await input.press('Enter');
            await expect(input).toHaveValue('My next request');
            await finishEvent.evaluate((finish) => finish());
            await expect(panel.locator('[data-assistant-did="saved-receipt"]')).toContainText('archived the order');
            await expect(panel.locator('[data-assistant-did="saved-receipt"] button')).toHaveCount(0);
        }
        finally {
            await application.close();
        }
    });
});
test('a resized assistant follows the person onto the new PO and finishes a detached reply', async ({ page, }) => {
    test.setTimeout(300_000);
    let release;
    const hold = new Promise((resolve) => {
        release = resolve;
    });
    const script = scriptedModel([
        () => ({ text: 'First answer.' }),
        () => ({ text: 'Slow reply finished.' }),
    ]);
    let calls = 0;
    const model = {
        modelId: script.modelId,
        async next(request) {
            if (++calls === 2) {
                request.onText?.('Working on the slow reply');
                await hold;
            }
            return script.next(request);
        },
    };
    await withEphemeralPostgres('panel-navigation', async ({ connection }) => {
        const app = await startComposedApplication({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            port: 0,
            tenantSlug: 'panel-navigation',
            assistantModel: async () => model,
        });
        try {
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.goto(app.baseUrl);
            const panel = page.locator('[data-assistant-panel]');
            const toggle = page.getByRole('button', {
                name: 'Assistant',
                exact: true,
            });
            await toggle.click();
            await panel.locator('textarea').fill('First question');
            await panel.getByRole('button', { name: 'Send' }).click();
            await expect(panel).toContainText('First answer.');
            const separator = panel.getByRole('separator');
            const before = (await panel.boundingBox());
            const handle = (await separator.boundingBox());
            const x = handle.x + handle.width / 2;
            await page.mouse.move(x, handle.y + 90);
            await page.mouse.down();
            await page.mouse.move(x - 70, handle.y + 90);
            await page.mouse.up();
            await expect(separator).toHaveAttribute('aria-valuenow', String(before.width + 70));
            await separator.focus();
            await separator.press('ArrowRight');
            const width = before.width + 54;
            await expect(separator).toHaveAttribute('aria-valuenow', String(width));
            await openNavigationGroups(page);
            await page
                .getByRole('navigation', { name: 'Release navigation' })
                .getByRole('link', { name: 'Purchase orders', exact: true })
                .click();
            await expect(panel).toBeVisible();
            await expect(panel.locator('[data-assistant-said]')).toHaveText('First question');
            await expect(panel.locator('[data-assistant-reply]')).toHaveText('First answer.');
            expect((await panel.boundingBox()).width).toBe(width);
            await panel.locator('textarea').fill('Take your time');
            await panel.getByRole('button', { name: 'Send' }).click();
            await expect(panel).toContainText('Working on the slow reply');
            await page.getByRole('link', { name: 'New', exact: true }).click();
            await expect(panel.locator('[data-assistant-step]')).toHaveText('Thinking');
            await expect(panel.locator('[data-assistant-status]')).toBeVisible();
            release();
            await expect(panel).toContainText('Slow reply finished.');
            const save = page.getByRole('button', {
                name: 'Save draft',
                exact: true,
            });
            await save.click({ trial: true });
            const dock = (await panel.boundingBox());
            const button = (await save.boundingBox());
            expect(button.x + button.width).toBeLessThanOrEqual(dock.x);
            expect(await page
                .locator('main')
                .evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(dock.x);
            expect(await page
                .locator('.topbar')
                .evaluate((el) => el.getBoundingClientRect().right)).toBe(1440);
            for (const scheme of ['light', 'dark']) {
                await page.emulateMedia({
                    colorScheme: scheme,
                    reducedMotion: 'reduce',
                });
                for (const viewport of [
                    { width: 1440, height: 900 },
                    { width: 390, height: 844 },
                ]) {
                    await page.setViewportSize(viewport);
                    if (viewport.width === 390)
                        expect(await panel.boundingBox()).toEqual({
                            x: 0,
                            y: 0,
                            ...viewport,
                        });
                    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
                    if (process.env.LOOK_EVIDENCE_OUT) {
                        const out = resolve(process.env.LOOK_EVIDENCE_OUT, 'panel-2');
                        mkdirSync(out, { recursive: true });
                        await page.screenshot({
                            path: resolve(out, `po-${String(viewport.width)}-${scheme}.png`),
                        });
                    }
                }
            }
            await page.setViewportSize({ width: 960, height: 900 });
            // The resize handler restores the preferred desktop width after mobile.
            // Observe it before measuring the handle and starting the drag.
            await expect(separator).toHaveAttribute('aria-valuenow', String(width));
            const narrow = (await separator.boundingBox());
            await page.mouse.move(narrow.x + narrow.width / 2, narrow.y + 80);
            await page.mouse.down();
            await page.mouse.move(10, narrow.y + 80);
            await page.mouse.up();
            await expect(separator).toHaveAttribute('aria-valuenow', '480');
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(960);
            await page.setViewportSize({ width: 1440, height: 900 });
            // A real click reaches the form even with the dock against its footer.
            await Promise.all([
                page.waitForRequest((request) => request.isNavigationRequest() &&
                    new URLSearchParams(request.postData() ?? '').get('draftAction') ===
                        'save'),
                save.click(),
            ]);
            await expect(page.locator('[data-document-editor] [aria-invalid=true]').first()).toBeVisible();
            await expect(panel).toBeVisible();
            await panel.getByRole('button', { name: 'Close the assistant' }).click();
            await page.goto(app.baseUrl);
            await expect(panel).toBeHidden();
            await toggle.click();
            await expect(panel).toContainText('Slow reply finished.');
            await panel.getByRole('button', { name: 'New chat' }).click();
            await page.reload();
            await expect(panel).toBeVisible();
            await expect(panel.locator('[data-assistant-log]')).toBeEmpty();
        }
        finally {
            release();
            await app.close();
        }
    });
});
/**
 * The panel's evidence for LOOK-1, written where the look proof writes its
 * screenshots when LOOK_EVIDENCE_OUT names a directory; otherwise nothing.
 */
async function shootAssistant(page) {
    const out = process.env.LOOK_EVIDENCE_OUT;
    if (!out)
        return;
    mkdirSync(resolve(out), { recursive: true });
    const original = page.viewportSize();
    for (const scheme of ['light', 'dark'])
        for (const [width, height] of [
            [1440, 900],
            [390, 844],
        ]) {
            // Reduced motion: no colour transition is caught half-way through
            // the change of theme (LOOK-1).
            await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
            await page.setViewportSize({ width, height });
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
            await page.screenshot({
                path: `${resolve(out)}/app-assistant-${String(width)}-${scheme}.png`,
            });
        }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: null });
    if (original)
        await page.setViewportSize(original);
}
