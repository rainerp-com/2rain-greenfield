"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-427 (estimate 300 s)
/**
 * FIRST-PAGE-1 by clicking, in a real browser on the running application: the
 * company makes a page and a day in Customize, a technician meets their page
 * on a phone, and nobody meets what is not theirs to see.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const first_page_world_js_1 = require("../helpers/first-page-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
let w;
let app;
let clicks;
(0, node_test_1.before)(async () => {
    w = await (0, first_page_world_js_1.firstPageWorld)('first-page-clicks');
    await w.made(first_page_world_js_1.MACHINE, { name: 'Loader' });
    const job = (name, promised, technician) => w.made(first_page_world_js_1.JOB, { name, value: '1', promised }, { technician });
    await job('Pump of Ben', '2026-12-07', w.ben.worker);
    await job('Gate of Ben', '2026-12-10', w.ben.worker);
    await job('Fence of Ana', '2026-12-01', w.ana.worker);
    await w.round('North round', '2026-12-07');
    app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: (0, first_page_world_js_1.firstPageRelease)(),
    });
    clicks = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
});
(0, node_test_1.after)(async () => {
    await clicks?.close();
    await app?.close();
});
const signIn = (actor) => clicks.page
    .context()
    .addCookies([
    { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
]);
const html = async (path = '/') => {
    const response = await clicks.page
        .context()
        .request.get(app.baseUrl + path, { maxRedirects: 0 });
    return {
        status: response.status(),
        text: await response.text(),
        to: response.headers().location,
    };
};
/** Where `/` leads whoever has no page: Today, with its company. */
const TODAY_IN_ITS_COMPANY = /^\/\?northstar\.app%3Aparameter\.on_hand_legal_entity_id=/u;
const part = (key) => clicks.page.locator(`[data-first-page-part="${key}"]`);
(0, node_test_1.default)('a technician meets their page on a phone: their jobs, what is late, a new job', async () => {
    const { o, page } = clicks;
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    await signIn('buyer');
    await page.setViewportSize({ width: 390, height: 844 });
    await o.visit(app.baseUrl);
    strict_1.default.equal(await page.locator('main h1').innerText(), 'Technician');
    strict_1.default.equal(await page.locator('[data-first-page-choice]').count(), 0);
    // Two of the three jobs are this person's; one of them is late.
    strict_1.default.match(await part(first_page_world_js_1.PART.jobs).innerText(), /Jobs\s+2/u);
    strict_1.default.match(await part(first_page_world_js_1.PART.late).innerText(), /Late, Late\s+1\s+Not everything is shown to you/u);
    strict_1.default.match(await part(first_page_world_js_1.PART.jobsList).innerText(), /Pump of Ben/u);
    // Each value has its name beside it, though the heads are not on a phone.
    strict_1.default.match(await part(first_page_world_js_1.PART.jobsList)
        .locator('td', { hasText: 'Open' })
        .first()
        .evaluate((cell) => getComputedStyle(cell, '::before').content), /Status/u);
    const sent = await page.content();
    strict_1.default.doesNotMatch(sent, /Fence of Ana|North round/u);
    // Nothing on the page is wider than the phone.
    strict_1.default.ok(await page.evaluate(() => document.documentElement.scrollWidth <=
        document.documentElement.clientWidth), 'the page scrolls sideways');
    strict_1.default.deepEqual(await page
        .locator('main [data-first-page-part]')
        .evaluateAll((all) => all.map((one) => one.getAttribute('data-first-page-part'))), [first_page_world_js_1.PART.late, first_page_world_js_1.PART.jobs, first_page_world_js_1.PART.jobsList, first_page_world_js_1.PART.newJob]);
    await part(first_page_world_js_1.PART.late).click();
    await page.waitForLoadState('load');
    const listed = async () => (await page.locator('main table tbody').innerText()).replace(/\s+/gu, ' ');
    strict_1.default.match(await listed(), /Pump of Ben.*Dec 7, 2026.*\b3\b/u);
    strict_1.default.doesNotMatch(await listed(), /Gate of Ben/u);
    // Something else can be late too, and it is not said what.
    strict_1.default.equal(await page.locator('[data-list-partly]').count(), 1);
    await page.getByRole('link', { name: /^Due today/u }).click();
    await page.waitForLoadState('load');
    strict_1.default.match(await listed(), /Gate of Ben.*Dec 10, 2026/u);
    strict_1.default.doesNotMatch(await listed(), /Pump of Ben/u);
    strict_1.default.doesNotMatch(await page.content(), /Fence of Ana|North round/u);
    strict_1.default.ok(await page.evaluate(() => document.documentElement.scrollWidth <=
        document.documentElement.clientWidth), 'Late scrolls sideways');
    await page
        .getByRole('link', { name: /Gate of Ben/u })
        .first()
        .click();
    await page.waitForLoadState('load');
    strict_1.default.match(await o.text(), /Gate of Ben/u);
    await o.visit(app.baseUrl);
    await part(first_page_world_js_1.PART.newJob).click();
    await page.waitForLoadState('load');
    await o.fill('Name', 'Made from the first page');
    await o.fill('Value', '5');
    await page.setViewportSize({ width: 1280, height: 900 });
});
(0, node_test_1.default)('a right taken away takes its part off the page, not even its name is left', async () => {
    const { o, page } = clicks;
    await signIn('buyer');
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    await o.visit(`${app.baseUrl}/?home=${first_page_world_js_1.TECHNICIAN}&company=${agent_world_js_1.COMPANY}`);
    strict_1.default.equal(await part(first_page_world_js_1.PART.jobs).count(), 1);
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.TECHNICIAN,
        may: (id) => (0, first_page_world_js_1.technicianMay)(id) && !/custom_jobs/u.test(id),
    });
    // Every part of the page was about jobs: Today opens, as without a page.
    const { to, text } = await html();
    strict_1.default.doesNotMatch(text, /data-first-page/u);
    strict_1.default.match(to ?? '', TODAY_IN_ITS_COMPANY);
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.TECHNICIAN,
        may: (id) => (0, first_page_world_js_1.technicianMay)(id) && !/custom_jobs_create/u.test(id),
    });
    await o.visit(app.baseUrl);
    strict_1.default.equal(await part(first_page_world_js_1.PART.jobs).count(), 1);
    strict_1.default.equal(await part(first_page_world_js_1.PART.newJob).count(), 0, 'a button is shown to whoever may not press it');
    strict_1.default.doesNotMatch(await page.locator('main').innerHTML(), /New jobs/u);
});
(0, node_test_1.default)('two roles: both pages are named, one press changes, and the last one opens again', async () => {
    const { o, page } = clicks;
    const all = () => true;
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay }, { key: first_page_world_js_1.OFFICE, may: all });
    await o.visit(`${app.baseUrl}/?home=${first_page_world_js_1.OFFICE}`);
    strict_1.default.equal(await page.locator('main h1').innerText(), 'Office');
    const choice = page.locator('[data-first-page-choice]');
    strict_1.default.deepEqual(await choice.locator('a').allInnerTexts(), [
        'Office',
        'Technician',
    ]);
    strict_1.default.match(await part(first_page_world_js_1.PART.roundsList).innerText(), /North round/u);
    strict_1.default.match(await part(first_page_world_js_1.PART.machines).innerText(), /Machines\s+1/u);
    // SCREENS-UPGRADE-1: a report with a chart is drawn there, under its name.
    const drawn = page.locator('section[data-first-page-part^="report "]');
    strict_1.default.match(await drawn.locator('h2').innerText(), /^Rounds by day$/u);
    strict_1.default.ok((await drawn.locator('[data-chart-bar]').count()) > 0);
    // The report opens in the page's company.
    await page.getByRole('link', { name: 'Rounds by day' }).first().click();
    await page.waitForLoadState('load');
    strict_1.default.match(await o.text(), /Rounds by day/u);
    strict_1.default.doesNotMatch(await o.text(), /not available/u);
    await o.visit(app.baseUrl);
    await choice.getByRole('link', { name: 'Technician' }).click();
    await page.waitForLoadState('load');
    strict_1.default.equal(await page.locator('main h1').innerText(), 'Technician');
    await o.visit(app.baseUrl);
    strict_1.default.equal(await page.locator('main h1').innerText(), 'Technician');
    // A page of a role they do not have is not opened by its address.
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.OFFICE,
        may: (id) => !/custom_rounds/u.test(id),
    });
    await o.visit(`${app.baseUrl}/?home=${first_page_world_js_1.TECHNICIAN}`);
    strict_1.default.equal(await page.locator('main h1').innerText(), 'Office');
    strict_1.default.deepEqual(await page
        .locator('main [data-first-page-part]')
        .evaluateAll((shown) => shown.map((one) => one.getAttribute('data-first-page-part'))), [first_page_world_js_1.PART.machines, first_page_world_js_1.PART.late]);
    strict_1.default.doesNotMatch(await page.locator('main').innerHTML(), /Rounds|custom_rounds/u);
});
(0, node_test_1.default)('who has no page opens Today exactly as before', async () => {
    await signIn('manager');
    // With two companies Today asks which one, until one was chosen.
    const today = `/?surface=${agent_world_js_1.NS}:surface.inventory_today`;
    strict_1.default.equal((await html()).status, (await html(today)).status);
    strict_1.default.doesNotMatch((await html()).text, /data-first-page/u);
    const chosen = `${today}&${agent_world_js_1.NS}:parameter.on_hand_legal_entity_id=${agent_world_js_1.COMPANY}`;
    strict_1.default.equal((await html(chosen)).status, 200);
    const first = await html();
    strict_1.default.equal(first.status, 303);
    strict_1.default.match(first.to ?? '', TODAY_IN_ITS_COMPANY);
    const page = await html(first.to);
    strict_1.default.equal(page.status, 200);
    strict_1.default.match(page.text, /<title>Today · /u);
    strict_1.default.doesNotMatch(page.text, /data-first-page/u);
    // A company that is not theirs is refused, a role that is not named ignored.
    await signIn('buyer');
    strict_1.default.equal((await html('/?home=office&company=00000000-0000-4000-8000-000000000000'))
        .status, 422);
});
(0, node_test_1.default)('the company says by when, and makes a page, in Customize', async () => {
    const { o, page } = clicks;
    await signIn('manager');
    const open = async (legend, on) => {
        await page.goto(`${app.baseUrl}/?customize`);
        const form = page.locator('form', {
            has: page.locator('input[name="changeKind"]'),
            hasText: legend,
        });
        const label = (await form.locator('option').allInnerTexts()).find((text) => typeof on === 'string' ? text === on : on.test(text));
        strict_1.default.ok(label, `${legend} does not offer ${String(on)}`);
        await form.locator('select[name="offer"]').selectOption({ label });
        await form.getByRole('button', { name: 'Continue' }).click();
        await page.waitForLoadState('load');
    };
    const publish = async (says) => {
        await page.getByRole('button', { name: 'Draft change' }).click();
        await page.waitForLoadState('load', { timeout: 180_000 });
        strict_1.default.match(await page.locator('body').innerText(), says);
        for (const step of ['Approve', 'Activate now']) {
            await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
        }
    };
    // Three working days instead of two.
    await open('When a stage is late', /^Rounds \(now: /u);
    await page.locator('select[name="state"]').selectOption({ label: 'Loading' });
    await page.locator('input[name="days"]').fill('3');
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
        await page.getByLabel(day, { exact: true }).check();
    await publish(/Loading: 3 working days after it began \(Monday, Tuesday, Wednesday, Thursday, Friday\)\. Before: Loading: 2 working days/u);
    // The office's page now starts with what is late; the form shows it as it is.
    await open('The first page of a role', 'Office (has a page now)');
    const place = (n) => page.locator(`select[name="parts:${String(n)}"]`);
    strict_1.default.equal(await place(1).inputValue(), first_page_world_js_1.PART.newRound);
    await place(1).selectOption(first_page_world_js_1.PART.late);
    await place(2).selectOption(first_page_world_js_1.PART.roundsList);
    await place(3).selectOption('');
    await place(4).selectOption('');
    await place(5).selectOption('');
    await publish(/Who has the role “Office” first meets this page, in this order: 1\. Number of records: Late, Late; 2\. List: Rounds\./u);
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may: () => true });
    await signIn('buyer');
    await o.visit(app.baseUrl);
    strict_1.default.deepEqual(await page
        .locator('main [data-first-page-part]')
        .evaluateAll((all) => all.map((one) => one.getAttribute('data-first-page-part'))), [first_page_world_js_1.PART.late, first_page_world_js_1.PART.roundsList]);
    // Monday 7 and three working days: Thursday 10, so it is due today.
    await part(first_page_world_js_1.PART.late).click();
    await page.waitForLoadState('load');
    await page.getByRole('link', { name: /^Due today/u }).click();
    await page.waitForLoadState('load');
    strict_1.default.match((await page.locator('main table tbody').innerText()).replace(/\s+/gu, ' '), /North round.*Dec 10, 2026/u);
});
