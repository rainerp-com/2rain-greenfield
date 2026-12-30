"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-409 (estimate 175 s)
/**
 * MANY-MAKERS-1 (b) clicked in a real browser: an owner adds a button that
 * makes a job for each approved phase of a project, and presses it: the names
 * stand there first.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const many_makers_clicks_js_1 = require("../helpers/many-makers-clicks.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('MANY-MAKERS-1 clicks: one for each linked record', { timeout: 900_000 }, async (t) => {
    await (0, many_makers_clicks_js_1.withManyMakersClicks)('many-makers-clicks-linked', async ({ w, change, press }) => {
        await t.test('a job for each phase, by name first', async () => {
            const review = await change('A button on Project creates a Job for each Phase', 'Review button', async (form) => {
                await form.locator('input[name="label"]').fill('Make jobs');
                await form
                    .locator(`select[name="copy ${NS}field.custom_job_name"]`)
                    .selectOption({ label: 'from Name of the Phase' });
                await form.getByLabel('Approved', { exact: true }).check();
            });
            strict_1.default.match(review, /for each “?Phase”? that names it through “?Project”?, is “?Approved”? and has none yet/u);
            const { id, phases } = await w.project('Hall', ['Roof', 'Floor']);
            const shown = await press('project', id, 'custom_project_job_generate');
            strict_1.default.match(shown.review, /Confirm makes 2 records, one for each linked record below.*Made for Floor Roof/u);
            strict_1.default.match(shown.result, /Made 2, one for each linked record\./u);
            strict_1.default.deepEqual((await w.jobs(phases)).map(({ name }) => name), ['Floor', 'Roof']);
        });
    });
});
