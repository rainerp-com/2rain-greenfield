"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-839 (estimate 420 s)
/**
 * TICK-ACT-1 by clicking, in a real browser on the running application. A repair
 * shop puts a button over the ticked rows of its jobs: of four, three are closed
 * and one is named with its open clock. Then the same block on a record type that
 * no code names: a day and a number typed for several rows, all of them or none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const ZORB = 'custom_zorb';
/** Jobs people clock on, and a record type nobody has heard of. */
const DESIGN = {
    kind: 'changeSet',
    patches: [
        ...(0, line_host_fixture_js_1.withClocks)(base, [line_host_fixture_js_1.lineTypes[0], line_host_fixture_js_1.lineTypes[2]], [line_host_fixture_js_1.JOB_ID]).flatMap((one) => (one.kind === 'changeSet' ? one.patches : [one])),
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Zorb',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Seen on', type: 'date' },
                { label: 'Spokes', type: 'decimal', scale: 2 },
            ],
        }),
    ],
};
(0, node_test_1.default)('ticked rows by clicking: three jobs close and one is named; a day and a number on several rows, all or none, and never twice', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('ticked-rows-clicks', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'ticked-rows-clicks',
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
            const w = (world = await (0, time_clock_world_js_1.timeWorld)('ticked-rows-clicks', undefined, {
                ...(0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), options.databaseUrl, options.tenantSlug),
                close: () => Promise.resolve(),
            }));
            const main = page.locator('main');
            const text = async () => (await main.innerText()).replace(/\s+/gu, ' ');
            /** The one button block, for the ticked rows of a list, live. */
            const button = async (list, label, does, refused, asks, says) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form').filter({
                    has: page.getByText('Add a button', {
                        exact: true,
                    }),
                });
                await form.locator('select[name=popup]').selectOption({
                    label: `${list} — one action (over the ticked rows)`,
                });
                await form.getByRole('button', { name: 'Choose fields' }).click();
                await page.getByLabel('Button label').fill(label);
                await page
                    .getByLabel('What it does on each ticked row')
                    .selectOption({ label: does });
                await page
                    .getByLabel('When one row is refused')
                    .selectOption({ label: refused });
                for (const [field, how] of Object.entries(asks))
                    await page
                        .locator(`select[name="ticked:ask:${agent_world_js_1.NS}:field.${field}"]`)
                        .selectOption({ label: how });
                await page
                    .getByRole('button', { name: 'Draft button' })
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
            const listOf = (local) => `${app.baseUrl}/?${new URLSearchParams({ surface: `${agent_world_js_1.NS}:surface.${local}_list`, [`${agent_world_js_1.NS}:parameter.${local}_list_legal_entity_scope`]: agent_world_js_1.COMPANY }).toString()}`;
            const tick = async (...names) => {
                for (const name of names)
                    await main
                        .getByRole('checkbox', { name: new RegExp(` ${name}$`, 'u') })
                        .check();
            };
            const stateOf = async (id) => {
                const { values } = await w.world.read(line_host_fixture_js_1.JOB, id);
                const [state] = Object.entries(values).flatMap(([field, value]) => field.includes(':derived_state_field.') ? [String(value)] : []);
                return state?.split('_').at(-1);
            };
            await t.test('four jobs ticked: three close, the one with an open clock is named and stays', async () => {
                await button('Job', 'Finish the ticked jobs', 'Close', 'The others are done: each row by itself', {}, [
                    /“Job” gets the button “Finish the ticked jobs” over the ticked rows\. It does “Close”/u,
                    /a refused one is named, and the others are done/u,
                    /No permission is added/u,
                ]);
                await w.link(w.ana);
                const ids = {};
                for (const name of ['Gate', 'Pump', 'Saw', 'Drill'])
                    ids[name] = await w.record(line_host_fixture_js_1.JOB, name);
                await w.clockIn(w.ana, line_host_fixture_js_1.JOB, ids.Saw);
                await o.visit(listOf(line_host_fixture_js_1.JOB));
                await tick('Gate', 'Pump', 'Saw', 'Drill');
                await o.press('Finish the ticked jobs');
                const read = await text();
                strict_1.default.match(read, /3 rows/u);
                strict_1.default.match(read, /Gate Open becomes Closed/u);
                strict_1.default.match(read, /Left out Saw: .*clock/iu);
                for (const id of Object.values(ids))
                    strict_1.default.equal(await stateOf(id), 'open', 'reading closed one');
                // The form as it is sent, kept to send it a second time.
                const sent = await main
                    .locator('form')
                    .filter({
                    has: page.locator('button[name=tickStep][value=press]'),
                })
                    .evaluate((form) => [
                    ...new FormData(form).entries(),
                ]);
                await o.press('Confirm: Finish the ticked jobs, 3 rows');
                strict_1.default.match(await text(), /Done: 3 rows/u);
                strict_1.default.deepEqual(await Promise.all(['Gate', 'Pump', 'Saw', 'Drill'].map((name) => stateOf(ids[name]))), ['closed', 'closed', 'open', 'closed']);
                // The same form once more: nothing is done twice.
                const again = await page.evaluate(async ({ url, fields }) => (await fetch(url, {
                    method: 'POST',
                    body: new URLSearchParams(fields),
                })).text(), {
                    url: listOf(line_host_fixture_js_1.JOB),
                    fields: [
                        ...sent.map(([name, value]) => [name, String(value)]),
                        ['tickStep', 'press'],
                    ],
                });
                strict_1.default.match(again, /Done: none/u);
                strict_1.default.match(again, /this form did it before/u);
            });
            await t.test('a type no code names: one day for all, a number in each row; one changed meanwhile stops all', async () => {
                await button('Zorb', 'Note them', 'Change fields', 'Nothing is done: all rows or none', {
                    [`${ZORB}_seen_on`]: 'Once for all rows',
                    [`${ZORB}_spokes`]: 'In each row',
                }, [
                    /The person types “Seen on” once for all of them/u,
                    /The person types “Spokes” in each row/u,
                    /All of it is done, or none/u,
                ]);
                const field = (local) => `${agent_world_js_1.NS}:field.${ZORB}_${local}`;
                const [one, two] = [
                    await w.record(ZORB, 'One'),
                    await w.record(ZORB, 'Two'),
                ];
                const seen = async (id) => {
                    const { values } = await w.world.read(ZORB, id);
                    return [values[field('seen_on')], values[field('spokes')]];
                };
                await o.visit(listOf(ZORB));
                await tick('One', 'Two');
                await o.press('Note them');
                await page
                    .getByLabel('Seen on', { exact: true })
                    .fill('2031-05-06');
                await page.getByLabel('Spokes, One').fill('3.5');
                await page.getByLabel('Spokes, Two').fill('4');
                await o.press('Read what will happen');
                strict_1.default.match(await text(), /One Seen on: nothing becomes May 6, 2031; Spokes: nothing becomes 3\.5/u);
                // GOING-OUT-1: a date years ahead is said, and may be confirmed.
                strict_1.default.match(await text(), /“Seen on” is 2031-05-06, \d+ days from today\. That is further away than a year\./u);
                // Somebody else changes one of them meanwhile.
                const edited = await w.invoke('manager', `${ZORB}_update`, {
                    recordId: two,
                    expectedRevision: 1,
                    patch: { [field('name')]: 'Two B' },
                });
                strict_1.default.equal(edited.outcome, 'succeeded');
                await o.press('Confirm: Note them, 2 rows');
                const again = await text();
                strict_1.default.match(again, /Nothing was done yet/u);
                strict_1.default.match(again, /Two B: it changed/u);
                strict_1.default.deepEqual(await seen(one), [null, null]);
                await o.press('Confirm: Note them, 1 row');
                strict_1.default.match(await text(), /Done: 1 row/u);
                strict_1.default.deepEqual(await seen(one), ['2031-05-06', '3.50']);
                strict_1.default.deepEqual(await seen(two), [null, null]);
            });
        }
        catch (error) {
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
