"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-854 (estimate 240 s)
// BULK-1 by clicking, in a real browser on the running application: a button a
// company made over the list of its own record type, done to all that match.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bulk_fixture_js_1 = require("../helpers/bulk-fixture.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const PRICE = (0, bulk_fixture_js_1.boxField)('price');
const DAY = (0, bulk_fixture_js_1.boxField)('day');
(0, node_test_1.default)('a button of a list, for all that match', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('bulk-list', async (worlds) => {
        const compiledApplication = (0, bulk_fixture_js_1.bulkRelease)();
        const world = await worlds.fresh('bulk-list', compiledApplication);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication,
            port: 0,
        });
        const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl, max: 1 });
        const main = page.locator('main');
        const text = async () => (await main.innerText()).replace(/\s+/gu, ' ');
        const box = async (name, values) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await world.invoke(`${bulk_fixture_js_1.BOX}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, bulk_fixture_js_1.boxField)('name')]: name, ...values },
                relations: {},
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            return recordId;
        };
        const boxes = async () => new Map((await world.list(`${agent_world_js_1.NS}:query.${bulk_fixture_js_1.BOX}_list`)).map((one) => [
            String(one.values[(0, bulk_fixture_js_1.boxField)('name')]),
            [
                Number(one.values[PRICE]),
                String(one.values[DAY] ?? '').slice(0, 10),
                one.revision,
            ],
        ]));
        const visit = (search) => o.visit(`${app.baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${bulk_fixture_js_1.BOX}_list`,
            [`${agent_world_js_1.NS}:parameter.${bulk_fixture_js_1.BOX}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            q: search,
        }).toString()}`);
        /** The bar comes with the first ticked row. */
        const open = async (search, matching) => {
            await visit(search);
            await main.locator('.record-selector__input').first().check();
            await o.press(`Reprice: all ${matching} that match`);
        };
        // The installation tries out a new type itself; only what comes now counts.
        const began = new Date();
        try {
            for (let from = 0; from < 60; from += 6)
                await Promise.all(Array.from({ length: 6 }, (_, at) => box(`Oak ${String(from + at)}`, {
                    [PRICE]: '100',
                    ...(from + at === 0 ? {} : { [DAY]: '2026-01-31' }),
                })));
            await box('Pine', { [PRICE]: '100', [DAY]: '2026-01-31' });
            await t.test('ten percent up and a week later, read first', async () => {
                await open('Oak', '60');
                await page.getByLabel('Price: how').selectOption('percentUp');
                await page.getByLabel('Price', { exact: true }).fill('10');
                await page.getByLabel('Day: how').selectOption('later');
                await page.getByLabel('Day: days').fill('7');
                await o.press('Read what will happen');
                const read = await text();
                strict_1.default.match(read, /59 records of 60 will change/u);
                strict_1.default.match(read, /Day: Jan 31, 2026; Price: 100\.00 CAD/u);
                strict_1.default.match(read, /Day: Feb 7, 2026; Price: 110\.00 CAD/u);
                strict_1.default.match(read, /1 record: A field that the new value/u);
                strict_1.default.deepEqual((await boxes()).get('Oak 1'), [100, '2026-01-31', 1]);
                await o.press('Confirm: Reprice, 59 records');
                for (let tries = 0; !/finished/u.test(await text()); tries += 1) {
                    strict_1.default.ok(tries < 40, await text());
                    await o.press('Look again');
                }
                strict_1.default.match(await text(), /60 of 60 done, finished/u);
                strict_1.default.match(await text(), /Changed: 59\. Left as they are: 1\./u);
                const now = await boxes();
                strict_1.default.deepEqual(now.get('Oak 0'), [100, '', 1]);
                strict_1.default.deepEqual(now.get('Oak 59'), [110, '2026-02-07', 2]);
                strict_1.default.deepEqual(now.get('Pine'), [100, '2026-01-31', 1]);
                // A person did it, and the history of each record says so.
                const { rows } = await admin.query(`SELECT i.channel, count(*) AS n FROM platform.trust_action_invocations i
            WHERE i.action_id = $1 AND i.recorded_at >= $2 GROUP BY 1`, [`${agent_world_js_1.NS}:operation.${bulk_fixture_js_1.BOX}_update`, began]);
                strict_1.default.deepEqual(rows, [{ channel: 'UI', n: '59' }]);
            });
            await t.test('found again under the list, and put back', async () => {
                await visit('Oak');
                strict_1.default.match(await text(), /Change .*60 of 60 done, finished/u);
                await o.press('Look');
                await o.press('Put it back');
                strict_1.default.match(await text(), /59 records of 59 will change/u);
                await o.press('Confirm: Put back, 59 records');
                for (let tries = 0; !/finished/u.test(await text()); tries += 1) {
                    strict_1.default.ok(tries < 40, await text());
                    await o.press('Look again');
                }
                strict_1.default.deepEqual((await boxes()).get('Oak 59'), [100, '2026-01-31', 3]);
            });
            await t.test('what is no answer is asked again', async () => {
                await open('Pine', '1');
                await page.getByLabel('Price: how').selectOption('percentDown');
                await page.getByLabel('Price', { exact: true }).fill('101');
                await page.getByLabel('Day', { exact: true }).fill('2026-05-01');
                await o.press('Read what will happen');
                strict_1.default.match(await text(), /Fill in “Price”\./u);
                strict_1.default.deepEqual((await boxes()).get('Pine'), [100, '2026-01-31', 1]);
            });
        }
        catch (error) {
            console.error(await text().catch(() => 'no page'));
            throw error;
        }
        finally {
            await admin.end();
            await close();
            await app.close();
            await world.close();
        }
    });
});
