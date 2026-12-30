"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-481 (estimate 200 s)
/**
 * LOOSE-ENDS-271 by clicking, in a real browser: a job is closed, its page
 * offers no clock and says why; the person named for it corrects its time and
 * reads, before the yes, that nobody can approve the job again and that the
 * 32.00 is settled by hand; the button then says the same.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const release = () => (0, time_billing_fixture_js_1.releaseOf)((0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS, [
    (app) => (0, time_billing_fixture_js_1.timeButton)(app, time_billing_fixture_js_1.JOB, { approvedStates: [`${agent_world_js_1.NS}:state.${time_billing_fixture_js_1.JOB}_closed`] }),
    () => ({ kind: 'declareTimeCorrections', entity: `${agent_world_js_1.NS}:entity.${time_billing_fixture_js_1.JOB}` }),
]).authored);
(0, node_test_1.default)('time corrected on a closed job: told before the yes, and by the button after it', async () => {
    const s = await (0, time_billing_world_js_1.timeBillingWorld)('loose-ends-clicks', release(), undefined, false);
    const { w } = s;
    const { runtime } = w.world;
    await s.rateRow(w.ben, '64');
    const drop = await (0, time_correctors_js_1.nameFor)(w, w.ana, [time_billing_fixture_js_1.JOB]);
    const job = await s.job('Repair the gate');
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, '2025-01-06T16:00:00Z', 120);
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
        queryGateway: runtime.queryGateway,
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        timeClock: runtime.timeClock,
        stepButtons: runtime.stepButtons,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${String(server.address().port)}`;
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(base);
    try {
        const where = `${base}/?${new URLSearchParams({ surface: `${agent_world_js_1.NS}:surface.${time_billing_fixture_js_1.JOB}_detail`, record: job, [(0, time_clock_world_js_1.SCOPE)(time_billing_fixture_js_1.JOB)]: agent_world_js_1.COMPANY }).toString()}`;
        const text = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        await o.visit(where);
        strict_1.default.equal(await o.offers('Clock in as Ana Ruiz'), true);
        await s.move(time_billing_fixture_js_1.JOB, job, 'approve_time');
        await s.move(time_billing_fixture_js_1.JOB, job, 'close_approved');
        const first = (await s.press(time_billing_fixture_js_1.JOB, job)).documentId;
        strict_1.default.equal((await s.issue(first, '128')).outcome, 'succeeded');
        await o.visit(where);
        strict_1.default.equal(await o.offers('Clock in as Ana Ruiz'), false);
        strict_1.default.match(await text(), /is Closed: the work on it is over, so no clock can start here\./u);
        await w.clock('2031-01-06T16:00:00Z');
        await page
            .getByRole('button', { name: /^Correct time: .*Ben Okafor/u })
            .click();
        const to = page.getByLabel('To', { exact: true });
        const typed = await to.inputValue();
        await to.fill(typed.replace(/T(\d\d):00/u, 'T$1:30'));
        await page.getByLabel('Reason').fill('Left at half past');
        await page.getByRole('button', { name: 'Review', exact: true }).click();
        const review = await text();
        strict_1.default.match(review, /\(2 h 0 min\).*\(2 h 30 min\)/u);
        strict_1.default.match(review, /is Closed, so it is finished now\..*cannot be approved again, so no button bills the corrected time, and nothing will remind you of it\. Settle it by hand\./u, 'the yes is asked without a word about the 32.00');
        strict_1.default.doesNotMatch(review, /only once it is approved again/u);
        await page
            .getByRole('button', { name: 'Correct time', exact: true })
            .click();
        strict_1.default.match(await text(), /The time of Ben Okafor is .* now\./u);
        await o.visit(where);
        strict_1.default.match(await text(), /Corrected/u);
        strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.JOB, job), /Repair the gate cannot be approved again: bill that time by hand\./u);
    }
    catch (error) {
        // What the person saw, for whoever reads a red run.
        console.error('\n' + (await o.text().catch(() => 'no page')));
        throw error;
    }
    finally {
        await close();
        await new Promise((resolve) => server.close(resolve));
        await drop();
    }
});
