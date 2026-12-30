"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-526 (estimate 257 s)
/**
 * LINE-HOST-1 by clicking, in a real browser on the running application: a
 * person opens one line from its record, clocks in there, writes what they
 * did, books on the line, and goes back to the record, which shows the hours.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
(0, node_test_1.default)('Ana opens a task from the job, clocks in there, writes what was done, and the job shows the hours', async () => {
    const compiledApplication = (0, line_host_fixture_js_1.lineHostRelease)();
    const w = await (0, time_clock_world_js_1.timeWorld)('line-host-clicks', compiledApplication);
    await w.link(w.ana);
    const line = async (local, parent, record, field, name) => {
        const made = await w.world.invoke(`${local}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [`${agent_world_js_1.NS}:field.${local}_line_number`]: '1',
                [`${agent_world_js_1.NS}:field.${local}_${field}`]: name,
            },
            relations: { [parent]: record },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    };
    const job = await w.record(line_host_fixture_js_1.JOB, 'Repair the gate');
    await line(line_host_fixture_js_1.TASK, line_host_fixture_js_1.TASK_PARENT, job, 'description', 'Paint the frame');
    const tool = await w.record(line_host_fixture_js_1.TOOL, 'Spray gun');
    await line(line_host_fixture_js_1.CHECK, `${agent_world_js_1.NS}:relation.${line_host_fixture_js_1.CHECK}_parent`, tool, 'what_to_check', 'Clean nozzle');
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication,
    });
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
    try {
        await w.clock('2031-05-06T08:00:00Z');
        /** A list of the menu, in the first of two companies when it asks. */
        const list = async (name) => {
            await o.sidebar(name);
            const own = page
                .getByRole('navigation', { name: 'Company', exact: true })
                .getByRole('link')
                .filter({ hasNotText: 'Company B' });
            if ((await own.count()) === 1)
                await Promise.all([page.waitForEvent('load'), own.click()]);
        };
        await o.home();
        await list('Job');
        await o.open('Repair the gate');
        const record = o.address();
        // The one way in: "Open line" on the row, named by the line itself.
        strict_1.default.equal(await page
            .getByRole('link', { name: 'Open line Paint the frame' })
            .count(), 1, 'no way leads from the record to its line');
        await o.open('Open line');
        strict_1.default.equal(await o.heading(), 'Paint the frame');
        const address = o.address();
        strict_1.default.ok(address.includes(`${line_host_fixture_js_1.TASK}_detail`), address);
        await (0, three_in_one_js_1.task)(o, 'Clock in as Ana Ruiz');
        await o.visit(address);
        // The bar at the top names the line by its words, not by its number.
        strict_1.default.match(await page.locator('body').innerText(), /Clocked in · Paint the frame/u);
        // SMALL-GAPS-271: what still runs is said on the line, the job and the list.
        await w.clock('2031-05-06T08:30:00Z');
        await o.visit(address);
        strict_1.default.match(await o.text(), /Actual hours 0\.50 · With a clock still running \(0\.50 so far\)\. What is billed, paid or booked counts 0\.00\./u);
        await o.visit(record);
        strict_1.default.match(await o.text(), /Hours on tasks 0\.50 · With a clock still running \(0\.50 so far\)\. What is billed, paid or booked counts 0\.00\. Removed lines are not counted\. All hours 0\.5 · With a clock still running\. What is billed, paid or booked does not count it yet\./u, 'the record leaves out a running clock without a word');
        await list('Job');
        strict_1.default.match(await o.text(), /0\.50 \(a clock is running\)/u, 'the list leaves out a running clock without a word');
        await o.visit(address);
        await w.clock('2031-05-06T14:30:00Z');
        await (0, three_in_one_js_1.task)(o, 'Clock out as Ana Ruiz', { Note: 'Two coats of primer.' });
        await o.visit(address);
        await (0, three_in_one_js_1.task)(o, 'Add log entry as Ana Ruiz', {
            Text: 'Sanded, then painted twice.',
        });
        await o.visit(address);
        const shown = await o.text();
        strict_1.default.match(shown, /Two coats of primer\./u);
        strict_1.default.match(shown, /Sanded, then painted twice\./u);
        // A booking on the line can be reached: it stands on the line's page.
        strict_1.default.ok(await o.offers('Hold Tool'), 'the booking cannot be reached');
        strict_1.default.doesNotMatch(shown, /Merge duplicate/u);
        // Back to the record, by its name in the trail.
        await page
            .getByRole('navigation', { name: 'Breadcrumb' })
            .getByRole('link', { name: 'Repair the gate' })
            .click();
        await page.waitForURL((url) => url.href.includes(`${line_host_fixture_js_1.JOB}_detail`));
        await o.visit(record);
        strict_1.default.match(await o.text(), /Hours on tasks 6\.50 · Removed lines are not counted\./u, 'the record does not show the hours of its line');
        await list('Job');
        strict_1.default.match(await o.text(), /6\.50/u, 'the list does not show the hours');
        // An action of the line with a step of its own: Start clocks in whoever
        // presses it, on this line.
        await o.visit(address);
        await (0, three_in_one_js_1.move)(o, 'Start');
        await o.visit(address);
        strict_1.default.match(await page.locator('body').innerText(), /Clocked in · Paint the frame/u, 'the action of the line did not clock the person in on it');
        await w.settle();
        // Removing the line: its page and the job's own form say what is lost.
        const leaving = '6.50 hours are clocked on this line. Once the line is removed, the Job no longer adds them up. The time entries are kept.';
        await o.visit(address);
        await page.getByLabel('More record actions').click();
        strict_1.default.ok((await o.text()).includes(leaving), 'who removes a line is not told that its hours leave the record');
        await o.visit(record);
        await o.press('Edit');
        await o.press('×');
        await o.press('Save draft');
        strict_1.default.ok((await o.text()).includes(`Line 1: ${leaving}`), 'the form that removes a line does not say that its hours leave');
        // A line without any block has the same way in and back.
        await list('Tool');
        await o.open('Spray gun');
        await o.open('Open line');
        strict_1.default.equal(await o.heading(), 'Clean nozzle');
        strict_1.default.equal(await page
            .getByRole('navigation', { name: 'Breadcrumb' })
            .getByRole('link', { name: 'Spray gun' })
            .count(), 1, 'the plain page of a line does not lead back');
        // Lines without hours say nothing, and a line is no record to merge.
        strict_1.default.equal(await page.locator('[data-line-hours-leaving]').count(), 0);
        strict_1.default.equal(await page.locator('[data-merge-duplicate]').count(), 0);
        // Until a company is chosen a list answers that it needs one (422).
        strict_1.default.deepEqual(o.problems().filter((problem) => !problem.includes('422')), []);
        o.stop();
    }
    catch (error) {
        // What the person saw, for whoever reads a red run.
        error.message +=
            '\n' + o.trace().slice(-8).join('\n') + '\n' + (await o.text());
        throw error;
    }
    finally {
        await close();
        await app.close();
        await w.close();
    }
});
