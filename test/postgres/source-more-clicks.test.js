"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-754 (estimate 240 s)
/**
 * SOURCES-MORE-1, clicked in a real browser: a pottery makes a list of the hours
 * at its kilns and one of what waits for a yes, over a record type named
 * nowhere in the code. It names them, chooses and orders their columns, says how
 * far back the hours go, and changes all of that again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const labour_cost_fixture_js_1 = require("../helpers/labour-cost-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const list_clicks_js_1 = require("../helpers/list-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const KILN = 'custom_kiln';
const kiln = `${agent_world_js_1.NS}:entity.${KILN}`;
const pottery = () => {
    const base = (0, labour_cost_fixture_js_1.readApp)();
    const chain = [
        {
            kind: 'addRecordType',
            label: 'Kiln',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'declareLifecycle',
            entity: kiln,
            initial: 'Cold',
            states: [{ label: 'Cold' }, { label: 'Firing' }],
            transitions: [{ label: 'Light', from: 'Cold', to: 'Firing' }],
        },
        { kind: 'requireApproval', entity: kiln, action: 'Light' },
    ];
    const authored = (0, line_host_fixture_js_1.applied)(base, (0, line_host_fixture_js_1.withClocks)(base, chain, [kiln]));
    return (0, clocks_fixture_js_1.releaseOf)({ ...authored, package: base.package });
};
(0, node_test_1.default)('SOURCES-MORE-1 clicks', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('source-more-clicks', async ({ connection: c }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'source-more-clicks',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            compiledApplication: pottery(),
            port: 0,
        });
        const { page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        let world;
        try {
            page.setDefaultTimeout(20_000);
            const w = (world = await (0, time_clock_world_js_1.timeWorld)('source-more-clicks', undefined, {
                ...(0, agent_world_js_1.worldOver)(app.runtime, String(c.database), options.databaseUrl, options.tenantSlug),
                close: () => Promise.resolve(),
            }));
            await w.link(w.ana);
            await w.link(w.ben);
            const { said, form, setUp, columns, ship, rows, heads, ...clicks } = (0, list_clicks_js_1.listClicks)(page, app.baseUrl);
            // There are two companies here, so the page is opened in one of them.
            const fromMenu = async (name) => {
                await clicks.fromMenu(name);
                const at = new URL(page.url());
                at.searchParams.set(`${agent_world_js_1.NS}:parameter.${KILN}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
                await page.goto(at.href);
            };
            const [big, small] = [
                await w.record(KILN, 'Big kiln'),
                await w.record(KILN, 'Small kiln'),
            ];
            // Yesterday, by the clock: 2 h and 1.5 h.
            const at = (hour, minute = 0) => {
                const day = new Date(Date.now() - 86_400_000);
                day.setUTCHours(hour, minute, 0, 0);
                return w.clock(day.toISOString());
            };
            await at(8);
            await w.clockIn(w.ana, KILN, big);
            await w.clockIn(w.ben, KILN, small);
            await at(9, 30);
            for (const [who, minute] of [
                [w.ben, 30],
                [w.ana, 60],
            ]) {
                await at(9, minute);
                await w.run(who.actor, async (view) => {
                    const [open] = (await app.runtime.timeClock.myOpenEntries(view))
                        .entries;
                    await app.runtime.timeClock.ownClockOut(view, {
                        entryId: open.entryId,
                        entryRevision: open.revision,
                    });
                });
            }
            await w.clock(null);
            await t.test('hours at the kilns, a list of their own', async () => {
                await setUp('New list: Clocked time');
                strict_1.default.match(await said(), /One row is: One time that a person was clocked in on a record\./u);
                await form().getByLabel('Name of the list').fill('At the kilns');
                await form().getByLabel('View name').fill('Everybody');
                await form().getByLabel('How many days back').fill('30');
                await columns('Record', 'Hours', 'Person');
                await form()
                    .getByLabel('Sort by', { exact: true })
                    .selectOption({ label: 'Hours' });
                const review = await ship();
                strict_1.default.match(review, /A new list, "At the kilns", in the menu/u);
                strict_1.default.match(review, /"At the kilns" list goes back 30 days/u);
                await fromMenu('At the kilns');
                strict_1.default.deepEqual(await heads(), ['Record', 'Hours', 'Person'], (await said()).slice(0, 900));
                strict_1.default.deepEqual(await rows(), [
                    'Small kiln 1.5 h Ben Okafor',
                    'Big kiln 2 h Ana Ruiz',
                ]);
                strict_1.default.match(await said(), /Only the last 30 days, from \d{4}-/u);
            });
            await t.test('renamed, turned round, and further back', async () => {
                await setUp('At the kilns');
                await page
                    .getByRole('link', { name: 'Change the view Everybody' })
                    .click();
                await form().waitFor();
                await form().getByLabel('Name of the list').fill('Firing hours');
                await form().getByLabel('How many days back').fill('60');
                await columns('Person', 'Record', 'Hours');
                const review = await ship();
                strict_1.default.match(review, /goes back 60 days/u);
                await fromMenu('Firing hours');
                strict_1.default.deepEqual(await heads(), ['Person', 'Record', 'Hours']);
                strict_1.default.match(await said(), /Only the last 60 days/u);
                strict_1.default.equal((await rows()).length, 2);
            });
            await t.test('what waits for a yes, a list of its own', async () => {
                await w.run('buyer', (view) => app.runtime.recordApprovals.submit(view, `${agent_world_js_1.NS}:operation.${KILN}_action_light`, { recordId: big, expectedRevision: 1 }, agent_world_js_1.COMPANY));
                await setUp('New list: Approvals that wait');
                await form().getByLabel('Name of the list').fill('To answer');
                await form().getByLabel('View name').fill('Open');
                await columns('What was asked', 'Record', 'Asked by');
                await ship();
                await fromMenu('To answer');
                strict_1.default.deepEqual(await heads(), [
                    'What was asked',
                    'Record',
                    'Asked by',
                ]);
                strict_1.default.deepEqual(await rows(), ['Light Big kiln Ben Okafor']);
                strict_1.default.doesNotMatch(await said(), /Only the last/u);
                await page.getByRole('link', { name: /Big kiln/u }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /Big kiln/u);
            });
            await t.test('answered beside its row, by buttons added here', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const missing = page.locator('form[data-acts-without-button]');
                await missing.evaluate((element) => {
                    for (let at = element; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                for (const act of ['Approve', 'Send back'])
                    await missing
                        .getByLabel(new RegExp(`To answer — ${act} \\(beside each row\\)`, 'u'))
                        .check();
                const review = await ship('Add these buttons');
                strict_1.default.match(review, /Behind it is “Approve”/u);
                strict_1.default.match(review, /The button gives nobody a right\. Only whoever the company named to approve/u);
                const answer = async (kiln, act, reason) => {
                    await fromMenu('To answer');
                    await page
                        .locator('tr[data-record-id]', { hasText: kiln })
                        .getByRole('button', { name: `${act}: ${kiln}` })
                        .click();
                    await page.waitForLoadState('load');
                    strict_1.default.match(await said(), /What was asked Light Record Kiln/u);
                    await page.getByLabel('Reason').fill(reason);
                    await page.getByRole('button', { name: 'Review' }).click();
                    await page.waitForLoadState('load');
                    const read = await said();
                    strict_1.default.ok(read.includes(reason), read.slice(0, 900));
                    await page
                        .getByRole('button', { name: act, exact: true })
                        .last()
                        .click();
                    await page.waitForLoadState('load');
                    return said();
                };
                // The buttons are a change of the application, and what was asked
                // before one is not approved after it.
                strict_1.default.match(await answer('Big kiln', 'Approve', 'The clay is dry'), /or the application itself, changed after the request was made/u);
                strict_1.default.match(await answer('Big kiln', 'Send back', 'Ask once more'), /It is sent back, with your reason\./u);
                for (const recordId of [big, small])
                    await w.run('buyer', (view) => app.runtime.recordApprovals.submit(view, `${agent_world_js_1.NS}:operation.${KILN}_action_light`, { recordId, expectedRevision: 1 }, agent_world_js_1.COMPANY));
                strict_1.default.match(await answer('Big kiln', 'Approve', 'The clay is dry'), /It is approved\./u);
                strict_1.default.match(await answer('Small kiln', 'Send back', 'The clay is wet'), /It is sent back, with your reason\./u);
                await fromMenu('To answer');
                strict_1.default.deepEqual(await rows(), []);
                const states = await w.run('buyer', async (view) => Promise.all([big, small].map(async (recordId) => (await app.runtime.recordApprovals.history(view, {
                    entityId: kiln,
                    recordId,
                    companyId: agent_world_js_1.COMPANY,
                })).map(({ status, decisionReason }) => [
                    status,
                    decisionReason,
                ]))));
                strict_1.default.deepEqual(states, [
                    [
                        ['DECLINED', 'Ask once more'],
                        ['APPROVED', 'The clay is dry'],
                    ],
                    [['DECLINED', 'The clay is wet']],
                ]);
            });
        }
        finally {
            await close();
            await world?.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
