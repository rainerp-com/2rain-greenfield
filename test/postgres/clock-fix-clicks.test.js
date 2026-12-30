"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-145 (estimate 480 s)
/**
 * CLOCK-FIX-1 by clicking, in a real browser on the running application: an
 * owner adds the three changes on their Customize forms, each approved and
 * made live; Ana clocks her day and her job, a wrong entry is put right by
 * the person named for it, a closed job takes no clock, and the last change
 * is rolled back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const DAY = 'custom_work_day';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** A job people clock on, and a record type for their days. */
const DESIGN = {
    kind: 'changeSet',
    patches: [
        ...(0, line_host_fixture_js_1.withClocks)(base, [line_host_fixture_js_1.lineTypes[0], line_host_fixture_js_1.lineTypes[2]], [line_host_fixture_js_1.JOB_ID]).flatMap((one) => (one.kind === 'changeSet' ? one.patches : [one])),
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Work day',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }),
    ],
};
(0, node_test_1.default)('an owner adds the stages, the corrections and the day by clicking; the day, a wrong entry and a closed job behave as they were told', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('clock-fix-clicks', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'clock-fix-clicks',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        let world;
        try {
            const set = await opened.service.draft(DESIGN, 'visualBuilder');
            strict_1.default.ok(set.status === 'drafted', JSON.stringify(set));
            await opened.service.approve(set.patchId);
            await opened.service.activate(set.patchId);
            const main = page.locator('main');
            const text = async () => (await main.innerText()).replace(/\s+/gu, ' ');
            /** Its form on Customize, what the approver reads, live. */
            const publish = async (legend, on, fill, says) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page
                    .locator('form')
                    .filter({ has: page.getByText(legend, { exact: true }) });
                await form
                    .locator('select[name=offer]')
                    .selectOption({ label: on });
                await form.getByRole('button', { name: 'Continue' }).click();
                await fill();
                await page
                    .getByRole('button', { name: 'Draft change' })
                    .click({ timeout: 120_000 });
                const read = await text();
                for (const line of says)
                    strict_1.default.match(read, line);
                await main
                    .getByRole('button', { name: 'Approve' })
                    .click({ timeout: 180_000 });
                await main
                    .getByRole('button', { name: 'Activate now' })
                    .click({ timeout: 180_000 });
                strict_1.default.match(await text(), /The change is live/u);
            };
            await publish('Where a clock may start', 'Job', () => page.getByLabel('Open', { exact: true }).check(), [
                /People can clock in on Job only while it is Open\./u,
                /Clock out is always possible\./u,
            ]);
            await publish('Correct time', 'Job', () => Promise.resolve(), [
                /New permission, given by name only: “Correct Job time”\. Nobody holds it when this goes live\./u,
                /the owner does not hold it either/u,
            ]);
            const clockTheDay = () => publish('Clock the whole day', 'Work day', () => Promise.resolve(), [/Adds to the Work day page: Start the day, End the day/u]);
            await clockTheDay();
            const w = (world = await (0, time_clock_world_js_1.timeWorld)('clock-fix-clicks', undefined, {
                ...(0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), options.databaseUrl, options.tenantSlug),
                close: () => Promise.resolve(),
            }));
            await w.link(w.ana);
            const job = await w.record(line_host_fixture_js_1.JOB, 'Repair the gate');
            const day = await w.record(DAY, 'Monday');
            const address = (local, recordId) => `${app.baseUrl}/?${new URLSearchParams({ surface: `${agent_world_js_1.NS}:surface.${local}_detail`, record: recordId, [(0, time_clock_world_js_1.SCOPE)(local)]: agent_world_js_1.COMPANY }).toString()}`;
            const [onJob, onDay] = [address(line_host_fixture_js_1.JOB, job), address(DAY, day)];
            // The company's calendar is six hours behind UTC in May.
            const at = (time) => w.clock(new Date(`2031-05-06T${time}:00-06:00`).toISOString());
            const press = async (where, label) => {
                await o.visit(where);
                await (0, three_in_one_js_1.task)(o, label);
            };
            const rollBack = async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                await page
                    .getByRole('button', { name: 'Roll back the latest change' })
                    .click({ timeout: 180_000 });
                strict_1.default.match(await text(), /The change is rolled back/u);
            };
            // The clock of the day is taken back while it is the last change: it
            // is gone from its page, and its entry is kept.
            await w.clock('2031-05-05T14:00:00.000Z');
            await press(onDay, 'Start the day as Ana Ruiz');
            await w.clock('2031-05-05T15:00:00.000Z');
            await press(onDay, 'End the day as Ana Ruiz');
            strict_1.default.equal((await w.heads()).length, 1);
            await rollBack();
            await o.visit(onDay);
            strict_1.default.equal(await o.offers('Start the day as Ana Ruiz'), false);
            strict_1.default.equal((await w.heads()).length, 1, 'a roll back lost time');
            await clockTheDay();
            // What “My time” and “Your days” were: the lists that Customize says
            // are ready, added with one press.
            await page.goto(`${app.baseUrl}/?customize`);
            const lists = page.locator('[data-ready-lists]');
            await lists.evaluate((element) => {
                for (let at = element; at; at = at.parentElement)
                    if (at instanceof HTMLDetailsElement)
                        at.open = true;
            });
            await lists
                .getByRole('button', {
                name: 'Add “Time”, “Time by day”, “Whole days”',
            })
                .click({ timeout: 120_000 });
            await main
                .getByRole('button', { name: 'Approve' })
                .click({ timeout: 180_000 });
            await main
                .getByRole('button', { name: 'Activate now' })
                .click({ timeout: 180_000 });
            strict_1.default.match(await text(), /The change is live/u);
            await at('08:00');
            await press(onDay, 'Start the day as Ana Ruiz');
            await at('08:15');
            await press(onJob, 'Clock in as Ana Ruiz');
            const bar = await page
                .locator('[data-time-clock-indicator]')
                .innerText();
            strict_1.default.match(bar, /Your day · Monday · since 08:00/u);
            strict_1.default.match(bar, /Clocked in · Repair the gate · since 08:15/u);
            await at('10:15');
            await press(onJob, 'Clock out as Ana Ruiz');
            await at('11:00');
            await press(onJob, 'Clock in as Ana Ruiz');
            await at('14:30');
            await press(onJob, 'Clock out as Ana Ruiz');
            await at('16:30');
            await press(onDay, 'End the day as Ana Ruiz');
            const myTime = async () => {
                await page.goto(`${app.baseUrl}/?${new URLSearchParams({ surface: `${agent_world_js_1.NS}:surface.custom_whole_days_list`, [`${agent_world_js_1.NS}:parameter.${DAY}_list_legal_entity_scope`]: agent_world_js_1.COMPANY, [`${agent_world_js_1.NS}:parameter.${line_host_fixture_js_1.JOB}_list_legal_entity_scope`]: agent_world_js_1.COMPANY }).toString()}`);
                return text();
            };
            strict_1.default.match(await myTime(), /Monday May 6, 2031 .*8\.5 h 5\.5 h 3 h/u);
            // Ana holds every right, and still does not correct time.
            const correct = page.getByRole('button', {
                name: /^Correct time: .*Ana Ruiz/u,
            });
            await o.visit(onJob);
            strict_1.default.equal(await correct.count(), 0, 'Correct is shown to anybody');
            const take = await (0, time_correctors_js_1.nameFor)(w, w.ana, [line_host_fixture_js_1.JOB]);
            await o.visit(onJob);
            await correct.first().click();
            await page.getByLabel('To', { exact: true }).fill('2031-05-06T09:45');
            await page.getByLabel('Reason').fill('Left at a quarter to ten');
            await page
                .getByRole('button', { name: 'Review', exact: true })
                .click();
            const review = await text();
            strict_1.default.match(review, /08:15 to 10:15 \(2 h 0 min\)/u);
            strict_1.default.match(review, /08:15 to 09:45 \(1 h 30 min\)/u);
            await page
                .getByRole('button', { name: 'Correct time', exact: true })
                .click();
            strict_1.default.match(await text(), /The time of Ana Ruiz is .* now\./u);
            await o.visit(onJob);
            strict_1.default.match(await text(), /Corrected/u);
            strict_1.default.match(await myTime(), /8\.5 h 5 h 3\.5 h/u, 'the day does not follow a corrected job');
            // Taken away while the form is open: the next press is refused.
            await o.visit(onJob);
            await correct.first().click();
            await take();
            await page.getByLabel('To', { exact: true }).fill('2031-05-06T09:00');
            await page.getByLabel('Reason').fill('Too late');
            await page
                .getByRole('button', { name: 'Review', exact: true })
                .click();
            strict_1.default.match(await text(), /not here for you to correct/u);
            // A closed job takes no clock, and the page says why.
            await o.visit(onJob);
            await (0, three_in_one_js_1.move)(o, 'Close');
            await o.visit(onJob);
            strict_1.default.equal(await o.offers('Clock in as Ana Ruiz'), false);
            strict_1.default.match(await text(), /This Job is Closed\. People can clock in only while it is Open\. Clocking out is always possible\./u);
            // Added by hand on the closed job: the page says so before the yes.
            const again = await (0, time_correctors_js_1.nameFor)(w, w.ana, [line_host_fixture_js_1.JOB]);
            await o.visit(onJob);
            await o.press('Add time');
            const box = (name) => page.locator(`[name="${agent_world_js_1.NS}:input.${line_host_fixture_js_1.JOB}_add_time_${name}"]`);
            const ana = box('person')
                .locator('option')
                .filter({ hasText: 'Ana Ruiz' });
            await box('person').selectOption((await ana.getAttribute('value')));
            await box('from').fill('2031-05-06T14:45');
            await box('to').fill('2031-05-06T15:15');
            await o.fill('Reason', 'Swept the yard');
            await o.press('Review Add time');
            const adding = await text();
            strict_1.default.match(adding, /2031-05-06 14:45/u);
            strict_1.default.match(adding, /This Job is Closed, so it is finished now\./u, 'time goes onto a closed job without a word');
            await o.press('Confirm Add time');
            strict_1.default.match(await text(), /Add time: done/u);
            strict_1.default.match(await myTime(), /8\.5 h 5\.5 h 3 h/u);
            await again();
            // The lists are taken back: the address says so, the day's clock is
            // still there, and the time on jobs is as it was.
            await rollBack();
            await o.visit(onDay);
            strict_1.default.equal(await o.offers('Start the day as Ana Ruiz'), true);
            await o.visit(onJob);
            strict_1.default.match(await text(), /Corrected/u);
            await page.goto(`${app.baseUrl}/?myTime`);
            strict_1.default.equal(await page.locator('[data-no-list-yet]').count(), 1);
            strict_1.default.equal((await w.heads()).length, 5, 'a roll back lost time');
        }
        catch (error) {
            // What the person saw, for whoever reads a red run.
            console.error('\n' +
                o.trace().slice(-8).join('\n') +
                '\n' +
                (await o.text().catch(() => 'no page')));
            throw error;
        }
        finally {
            await world?.close();
            await close();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
