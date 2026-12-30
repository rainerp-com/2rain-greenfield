"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-860 (estimate 260 s)
/**
 * EXCEL-IN-1 with the assistant: it drafts "Records from a file" for a type
 * that a company made, and it brings a file in for a person who gives it one in
 * the chat: the same check, the same review, the same yes. Models are scripted;
 * no AI service is asked.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const workbook_js_1 = require("../helpers/workbook.js");
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE = (0, workbook_js_1.workbook)([
    { name: 'Read me', rows: [['Voyages of May'], ['Two sheets']] },
    {
        name: 'Voyages',
        rows: [
            ['Number', 'Captain', 'Harbour', 'Fee'],
            ['V-1', 'Ada Example', 'Northpoint', { n: '12.5' }],
            ['V-1', null, 'Southend', { n: '7.5' }],
            ['V-2', 'Bo Example', 'Eastbay', { e: '#N/A' }],
            ['V-3', 'Cy Example', 'Westpier', { n: '20' }],
        ],
    },
]);
/** A model that says what `think` makes of the person's words and of what its
 * tools answered in this turn. */
const scripted = (think, seen = []) => ({
    modelId: 'made-up',
    next(request) {
        seen.push(request);
        const { conversation } = request;
        const last = conversation.findLastIndex(({ role }) => role === 'user');
        const asked = conversation[last];
        const next = think(asked.role === 'user' ? asked.text : '', conversation
            .slice(last)
            .flatMap((entry) => entry.role === 'tool'
            ? entry.results.map(({ content }) => JSON.parse(content))
            : []));
        return Promise.resolve({
            text: typeof next === 'string' ? next : '',
            toolCalls: typeof next === 'string'
                ? []
                : [
                    {
                        id: (0, node_crypto_1.randomUUID)(),
                        name: next.name,
                        input: next.input,
                    },
                ],
            stop: typeof next === 'string' ? 'end' : 'tools',
            usage: {
                inputTokens: 100,
                outputTokens: 10,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
            },
        });
    },
});
const plan = (intent) => ({
    name: 'erp_plan',
    input: { intents: [intent] },
});
(0, node_test_1.default)('the assistant sets the block up, and brings a workbook in for a person', { timeout: 900_000 }, async () => {
    const heard = [];
    const requests = [];
    let jobId = '';
    const chat = scripted((said, results) => {
        const last = results.at(-1);
        if (last)
            heard.push(last);
        if (/spreadsheet/iu.test(said))
            return last ? 'Drafted.' : plan({ kind: 'customization' });
        if (/take it back/iu.test(said))
            return last
                ? `Then: ${JSON.stringify(last)}`
                : plan({ job: jobId, turn: 'undo' });
        const file = 'voyages.xlsx';
        if (results.length === 0)
            return plan({ file });
        if (results.length === 1) {
            const [{ into }] = last.into;
            return plan({
                file,
                into,
                reading: {
                    sheet: 'Voyages',
                    ...(/They are in CAD/u.test(said)
                        ? { currencies: { Fee: 'CAD' } }
                        : {}),
                },
            });
        }
        return last.outcome === 'notRead'
            ? 'In which currency are the fees?'
            : `Then: ${JSON.stringify(last)}`;
    }, requests);
    const drafting = scripted(() => !choseKinds
        ? ((choseKinds = true),
            {
                name: 'choose_customization_kinds',
                input: { kinds: ['declareFileImport'] },
            })
        : {
            name: 'draft_customization',
            input: {
                kind: 'declareFileImport',
                entity: file_jobs_world_js_1.VOYAGE,
                take: true,
                same: [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.VOYAGE, 'field', 'number')],
                lineType: file_jobs_world_js_1.STOPS,
            },
        });
    let choseKinds = false;
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: w.f.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            const main = page.locator('main');
            const panel = page.locator('[data-assistant-panel]');
            const log = panel.locator('[data-assistant-log]');
            const ask = page.getByLabel('Ask the assistant');
            const say = async (text) => {
                await ask.fill(text);
                await panel.getByRole('button', { name: 'Send' }).click();
            };
            const list = w.f.app.baseUrl + w.listPath('custom_voyage');
            const count = async () => [
                (await w.live(file_jobs_world_js_1.VOYAGE)).length,
                (await w.live(file_jobs_world_js_1.STOPS)).length,
            ];
            // Nobody can give a file for a type that takes none.
            await page.goto(list);
            await page.getByRole('button', { name: 'Assistant' }).click();
            const attach = page.getByLabel('Attach a file');
            const voyages = {
                name: 'voyages.xlsx',
                mimeType: XLSX,
                buffer: FILE,
            };
            await attach.setInputFiles(voyages);
            await (0, test_1.expect)(log).toContainText('No record type takes a file from you here.');
            // The block, through the assistant's own draft.
            await say('Let people bring voyages in from a spreadsheet. Rows with one number are the stops of one voyage.');
            await (0, test_1.expect)(log).toContainText('I drafted it', {
                timeout: 4 * owner_clicks_js_1.COMPILE_WAIT,
            });
            await (0, test_1.expect)(log).toContainText('It comes in with all its lines or not at all.');
            await page.goto(`${w.f.app.baseUrl}/?customize`);
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await main
                .getByRole('button', { name: 'Approve', exact: true })
                .click();
            await main
                .getByRole('button', { name: 'Activate now', exact: true })
                .click();
            await (0, test_1.expect)(main).toContainText('The change is live');
            page.setDefaultTimeout(30_000);
            // A file in the chat: what the AI cannot know, it asks.
            await page.goto(list);
            if (!(await panel.isVisible()))
                await page.getByRole('button', { name: 'Assistant' }).click();
            await attach.setInputFiles(voyages);
            await (0, test_1.expect)(ask).toHaveValue('Bring in this file.\nFile: voyages.xlsx');
            await panel.getByRole('button', { name: 'Send' }).click();
            await (0, test_1.expect)(log).toContainText('In which currency are the fees?', {
                timeout: 60_000,
            });
            const where = heard.find(({ outcome }) => outcome === 'sayWhere');
            strict_1.default.deepEqual(where.sheets.map(({ sheet }) => sheet), ['Read me', 'Voyages']);
            strict_1.default.equal(where.into.length, 1);
            strict_1.default.match(JSON.stringify(heard.find(({ outcome }) => outcome === 'notRead')), /Say in which currency the amounts of/u);
            // All of it is read and shown; nothing is there before the yes.
            await say('They are in CAD. File: voyages.xlsx');
            const card = panel.locator('[data-assistant-plan]:not([data-assistant-settled])');
            await (0, test_1.expect)(card).toContainText('adds 2 records with 3 lines', {
                timeout: 60_000,
                ignoreCase: true,
            });
            await (0, test_1.expect)(card).toContainText('Bringing in a file always needs your OK.');
            await (0, test_1.expect)(card).toContainText('1 record is wrong and not saved');
            await (0, test_1.expect)(card).toContainText('40.00 CAD');
            await (0, test_1.expect)(card.locator('[data-assistant-more]')).toContainText('Fee: The spreadsheet shows an error here (#N/A).');
            await (0, test_1.expect)(card).toContainText('Northpoint');
            await (0, test_1.expect)(card.getByRole('link', { name: 'every row of “voyages.xlsx”' })).toHaveAttribute('href', /importJob=/u);
            strict_1.default.deepEqual(await count(), [0, 0]);
            jobId = /importJob=([0-9a-f-]{36})/u.exec(await card.innerHTML())[1];
            await card.getByRole('button', { name: /^Yes/u }).click();
            await (0, test_1.expect)(log).toContainText('Then: ', { timeout: 60_000 });
            strict_1.default.deepEqual(await count(), [2, 3]);
            // The rows were never told to the model, only what stands on the card.
            strict_1.default.doesNotMatch(JSON.stringify(requests.map(({ conversation }) => conversation)), /Southend/u);
            // Taken back through the chat, with a yes of its own.
            await say('Please take it back.');
            await (0, test_1.expect)(card).toContainText('back: 2 records', {
                timeout: 60_000,
            });
            strict_1.default.deepEqual(await count(), [2, 3]);
            await card.getByRole('button', { name: /^Yes/u }).click();
            await test_1.expect.poll(count, { timeout: 60_000 }).toEqual([0, 0]);
            // Another person, and another company, have no such file.
            const second = await w.secondCompany();
            const { runtime } = w.f.app;
            const kept = (actor, company) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => runtime.fileImport.jobs.kept(view, company, 'voyages.xlsx'));
            strict_1.default.ok(await kept('manager', w.f.scope));
            strict_1.default.equal(await kept('buyer', w.f.scope), null);
            strict_1.default.equal(await kept('manager', second), null);
        }
        finally {
            await browser.close();
        }
    }, (0, file_jobs_world_js_1.jobRelease)([]), {
        assistantModel: () => Promise.resolve(chat),
        draftingProvider: () => Promise.resolve(drafting),
    });
});
