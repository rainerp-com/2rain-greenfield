"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-384 (estimate 314 s)
/**
 * SMALL-GAPS-271, REPAIR S20 by clicking, in a real browser: an owner saves
 * the view "My open tasks" in Customize, without the tasks of draft jobs,
 * reads what it does, puts it live, and opens it from its tab.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const linked_view_fixture_js_1 = require("../helpers/linked-view-fixture.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
(0, node_test_1.default)('an owner saves a view without the tasks of draft jobs, and it follows the job', async () => {
    const compiledApplication = (0, linked_view_fixture_js_1.linkedRelease)(false);
    const w = await (0, time_clock_world_js_1.timeWorld)('linked-views-clicks', compiledApplication);
    const add = async (type, name, values = {}, links = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await w.world.invoke(`${type}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [`${agent_world_js_1.NS}:field.${type}_name`]: name, ...values },
            relations: links,
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return recordId;
    };
    const todo = { [linked_view_fixture_js_1.PROGRESS]: `${agent_world_js_1.NS}:option.custom_task_progress_to_do` };
    const draft = await add(linked_view_fixture_js_1.JOB, 'Pump of Birch Dairy');
    await add(linked_view_fixture_js_1.TASK, 'Weld the frame', todo, { [linked_view_fixture_js_1.TASK_JOB]: draft });
    await add(linked_view_fixture_js_1.TASK, 'Sweep the floor', todo);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication,
    });
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
    try {
        page.setDefaultTimeout(180_000);
        await page.goto(`${app.baseUrl}/?customize`);
        const choose = page.locator('[data-customize-form="saveListView"]');
        await choose.getByLabel('List').selectOption((0, linked_view_fixture_js_1.listOf)(linked_view_fixture_js_1.TASK));
        await choose.getByRole('button', { name: 'Set up view' }).click();
        const form = page.locator('[data-customize-form="savedView"]');
        await form.getByLabel('View name').fill(linked_view_fixture_js_1.OPEN_TASKS);
        await form.getByLabel('Progress').last().selectOption({ label: 'To do' });
        const stages = form.getByRole('group', { name: 'Job: Status' });
        await stages.getByLabel('Show').selectOption({ label: 'all but these' });
        await stages.getByLabel('Draft').check();
        if (process.env.LINKED_SHOTS)
            await page.screenshot({
                path: `${process.env.LINKED_SHOTS}-form.png`,
                fullPage: true,
            });
        await form.getByRole('button', { name: 'Draft view' }).click();
        const said = (await page.locator('[data-customize-diff]').innerText()).replace(/\s+/gu, ' ');
        strict_1.default.match(said, /Filter: Progress is To do\. It leaves out records whose Job has Status Draft\. One without a Job stays\. Who may not see the Job records cannot open this view\./u);
        await page.getByRole('button', { name: 'Approve', exact: true }).click();
        await page.getByRole('button', { name: 'Activate now' }).click();
        await page.locator('[data-customize-result="activated"]').waitFor();
        const url = `${app.baseUrl}/?${new URLSearchParams({
            surface: (0, linked_view_fixture_js_1.listOf)(linked_view_fixture_js_1.TASK),
            [`${agent_world_js_1.NS}:parameter.${linked_view_fixture_js_1.TASK}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`;
        const open = async (expected) => {
            await o.visit(url);
            const tab = page
                .getByRole('navigation', { name: 'Views' })
                .getByRole('link', { name: new RegExp(`^${linked_view_fixture_js_1.OPEN_TASKS}\\b`, 'u') });
            strict_1.default.equal(await tab.locator('[data-view-count]').innerText(), String(expected.length));
            await tab.click();
            const text = await o.text();
            strict_1.default.match(text, /This view leaves out records whose Job has Status Draft\./u);
            for (const task of ['Weld the frame', 'Sweep the floor'])
                strict_1.default.equal(text.includes(task), expected.includes(task), task);
        };
        await open(['Sweep the floor']);
        if (process.env.LINKED_SHOTS)
            await page.screenshot({
                path: `${process.env.LINKED_SHOTS}-list.png`,
                fullPage: true,
            });
        // The job is opened by its own button: its task is on the list at once.
        await o.visit(`${app.baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${linked_view_fixture_js_1.JOB}_detail`,
            record: draft,
            [`${agent_world_js_1.NS}:parameter.${linked_view_fixture_js_1.JOB}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`);
        await (0, three_in_one_js_1.move)(o, 'Open');
        await open(['Weld the frame', 'Sweep the floor']);
    }
    finally {
        await close();
        await app.close();
    }
});
