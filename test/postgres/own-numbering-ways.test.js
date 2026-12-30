"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-439 (estimate 130 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: every way a record is made gives it its number,
 * once: a form in the browser, the assistant, a button on another record, a
 * move that presses that button, a move that opens a record. All of them pass
 * one writer. And "Give numbers" where some records may not be changed, where
 * there are more than one press gives, and for a person who may not edit.
 *
 * Jobs and orders are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const many_rows_js_1 = require("../helpers/many-rows.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NUMBER = `${N}field.${own_numbering_fixture_js_1.JOBS}_job_number`;
(0, node_test_1.default)('every way a record is made numbers it once', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-ways', async ({ connection: c, pool }) => {
        const made = (0, three_in_one_setup_js_1.composeSteps)([...own_numbering_fixture_js_1.WAYS_SETUP, own_numbering_fixture_js_1.NUMBERED.jobs]);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(made.changes.map(({ patch }) => patch)),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'own-numbering-ways',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const jobs = async () => (await world.list(`${N}query.${own_numbering_fixture_js_1.JOBS}_list`)).map(({ values }) => [
            values[`${N}field.${own_numbering_fixture_js_1.JOBS}_title`],
            values[NUMBER] ?? null,
        ]);
        const numberOf = async (title) => (await jobs()).filter(([one]) => one === title).map(([, n]) => n);
        const create = (title, channel) => world.invoke(`${own_numbering_fixture_js_1.JOBS}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [`${N}field.${own_numbering_fixture_js_1.JOBS}_title`]: title },
            relations: {},
        }, { channel });
        /** A move that does more, reviewed first, as its page does it. */
        const move = async (recordId, action) => {
            const operationId = `${N}operation.${own_numbering_fixture_js_1.ORDERS}_action_${action}`;
            return app.runtime.entry.run(MANAGER, async (view) => {
                strict_1.default.ok((0, semantic_operation_gateway_js_1.moveDeclaresLinkedStep)(view, operationId));
                const reviewed = await app.runtime.operationGateway.prepareMoveReview(view, app.runtime.operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY);
                strict_1.default.ok(reviewed.grant, JSON.stringify(reviewed));
                const press = () => app.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: reviewed.input ?? null,
                    idempotencyKey: recordId,
                    confirmationGrant: reviewed.grant ?? null,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI'));
                strict_1.default.equal((await press()).outcome, 'succeeded');
                // The same request again answers as it did, and makes nothing.
                strict_1.default.equal((await press()).outcome, 'succeeded');
            });
        };
        const order = async (name) => (await world.create(own_numbering_fixture_js_1.ORDERS, { name })).recordId;
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            await t.test('typed in a form, which does not ask for it', async () => {
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_form&${N}parameter.${own_numbering_fixture_js_1.JOBS}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                const form = page.locator('main form').filter({
                    has: page.getByLabel(/^Title/u),
                });
                strict_1.default.equal(await form.getByLabel(/Job number/u).count(), 0);
                await form.getByLabel(/^Title/u).fill('By hand');
                await page.locator('[data-record-form-save]').click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /J-0101/u);
                strict_1.default.deepEqual(await numberOf('By hand'), ['J-0101']);
            });
            await t.test('by the assistant', async () => {
                const done = await create('Asked', 'AGENT');
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                strict_1.default.deepEqual(await numberOf('Asked'), ['J-0102']);
            });
            await t.test('by a button of another record, each press', async () => {
                const recordId = await order('Raised');
                const button = (0, own_numbering_fixture_js_1.makeJob)(made.authored).split(':operation.')[1];
                for (let press = 0; press < 2; press += 1) {
                    const done = await world.invoke(button, {
                        recordId,
                        expectedRevision: (await world.read(own_numbering_fixture_js_1.ORDERS, recordId))
                            .revision,
                    });
                    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                }
                strict_1.default.deepEqual((await numberOf('Raised')).sort(), [
                    'J-0103',
                    'J-0104',
                ]);
            });
            await t.test('by a move that presses the button', async () => {
                await move(await order('Accepted'), 'accept');
                strict_1.default.deepEqual(await numberOf('Accepted'), ['J-0105']);
            });
            await t.test('by a move that opens a record', async () => {
                const recordId = await order('Inspected');
                const input = {
                    recordId,
                    expectedRevision: (await world.read(own_numbering_fixture_js_1.ORDERS, recordId)).revision,
                };
                const idempotencyKey = (0, node_crypto_1.randomUUID)();
                for (let press = 0; press < 2; press += 1)
                    strict_1.default.equal((await world.invoke(`${own_numbering_fixture_js_1.ORDERS}_action_inspect`, input, {
                        idempotencyKey,
                    })).outcome, 'succeeded');
                strict_1.default.deepEqual(await numberOf('Inspected'), ['J-0106']);
            });
            await t.test('a record its stage locks is left out and said so; the others get theirs', async () => {
                const { rows: columns } = await pool.query(`SELECT c.table_name AS name, c.column_name AS column
                   FROM information_schema.columns c
                  WHERE c.table_schema = 'north_star_module'
                    AND c.data_type IN ('text', 'character varying')
                    AND EXISTS (SELECT 1 FROM information_schema.columns r
                                 WHERE r.table_schema = c.table_schema AND r.table_name = c.table_name
                                   AND r.column_name = 'legal_entity_id')`);
                let place = '';
                for (const { name, column } of columns)
                    if (!place &&
                        (await pool.query(`SELECT 1 FROM north_star_module."${name}" WHERE "${column}" = 'J-0106'`)).rowCount)
                        place = `UPDATE north_star_module."${name}" SET "${column}" = NULL WHERE "${column}" = ANY($1::text[])`;
                const [closed] = (await world.list(`${N}query.${own_numbering_fixture_js_1.JOBS}_list`)).filter(({ values }) => values[NUMBER] === 'J-0102');
                strict_1.default.equal((await world.invoke(`${own_numbering_fixture_js_1.JOBS}_action_close`, {
                    recordId: closed.recordId,
                    expectedRevision: closed.revision,
                })).outcome, 'succeeded');
                // As they were before the type was numbered.
                await pool.query(place, [['J-0101', 'J-0102', 'J-0103']]);
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_list`);
                await page
                    .getByRole('button', { name: 'Give numbers (3)' })
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /none J-0107 to J-0109/u);
                await page.getByRole('button', { name: 'Give numbers' }).click();
                await page.waitForLoadState('load');
                const answer = await said();
                strict_1.default.match(answer, /2 records got their number: J-0107 to J-0108\./u);
                strict_1.default.match(answer, /1 record was left out because records in their stage cannot be changed\./u);
                strict_1.default.deepEqual(await numberOf('By hand'), ['J-0107']);
                strict_1.default.deepEqual(await numberOf('Asked'), [null]);
                // Nothing was used up by the one left out.
                await create('After', 'UI');
                strict_1.default.deepEqual(await numberOf('After'), ['J-0109']);
            });
            await t.test('by a copy of a record, and the same press again makes nothing', async () => {
                const done = await create('Original', 'UI');
                const { recordId } = done.readBack;
                const [number] = await numberOf('Original');
                strict_1.default.equal(number, 'J-0110');
                const at = async () => (await world.read(own_numbering_fixture_js_1.JOBS, recordId)).revision;
                strict_1.default.equal((await world.invoke(`${own_numbering_fixture_js_1.JOBS}_action_close`, {
                    recordId,
                    expectedRevision: await at(),
                })).outcome, 'succeeded');
                const input = { recordId, expectedRevision: await at() };
                const idempotencyKey = (0, node_crypto_1.randomUUID)();
                const button = (0, own_numbering_fixture_js_1.copyJob)(made.authored).split(':operation.')[1];
                for (let press = 0; press < 2; press += 1)
                    strict_1.default.equal((await world.invoke(button, input, { idempotencyKey }))
                        .outcome, 'succeeded');
                strict_1.default.deepEqual((await numberOf('Original')).toSorted(), [
                    'J-0110',
                    'J-0111',
                ]);
            });
            await t.test('who may not edit the records is not offered it, and is refused', async () => {
                const jobs = (0, engine_press_js_1.listPress)(app.baseUrl, MANAGER.headers, own_numbering_fixture_js_1.JOBS, agent_world_js_1.COMPANY);
                const right = (revokedAt) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = ${revokedAt} WHERE permission_id = $1`, [`${N}permission.${own_numbering_fixture_js_1.JOBS}_update`]);
                const form = {
                    ...(await jobs.form()),
                    stepKey: (0, node_crypto_1.randomUUID)(),
                };
                strict_1.default.ok(form.stepDigest);
                await right('clock_timestamp()');
                try {
                    const list = await fetch(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_list`, MANAGER);
                    strict_1.default.equal(list.status, 200);
                    strict_1.default.doesNotMatch(await list.text(), /step-button/u);
                    strict_1.default.equal((await jobs.open()).status, 403);
                    strict_1.default.equal((await jobs.post(form)).status, 403);
                    // The engine asks by itself too, whoever calls it.
                    const engine = app.runtime.engines.of('giveNumbers');
                    const own = await app.runtime.entry.run(MANAGER, async (view) => {
                        const list = {
                            entityId: `${N}entity.${own_numbering_fixture_js_1.JOBS}`,
                            company: agent_world_js_1.COMPANY,
                            recordId: null,
                            rowId: null,
                        };
                        return {
                            may: await engine.may(view, list, {}),
                            there: await engine.there(view, list),
                            read: await engine.read(view, list, {}, { filled: true, search: {} }),
                        };
                    });
                    strict_1.default.deepEqual(own, {
                        may: false,
                        there: null,
                        read: { kind: 'refused', reason: 'notAllowed' },
                    });
                }
                finally {
                    await right('NULL');
                }
                // From another site, or without its key, it is no press at all.
                for (const [origin, stepKey] of [
                    ['https://elsewhere.example', (0, node_crypto_1.randomUUID)()],
                    [app.baseUrl, ''],
                ])
                    strict_1.default.equal((await jobs.post({ ...form, stepKey }, origin)).status, 400);
                strict_1.default.deepEqual(await numberOf('Asked'), [null]);
            });
            await t.test('one press goes on over three parts, and the last page says what all of them did and left out', async (sub) => {
                // “Asked” is closed and the oldest; sixty more from before.
                const [open] = (await world.list(`${N}query.${own_numbering_fixture_js_1.JOBS}_list`)).filter(({ values }) => values[NUMBER] === 'J-0109');
                const table = await (0, many_rows_js_1.tableOf)(pool, open.recordId);
                const number = table.columns.find((name) => table.row[name] === 'J-0109');
                await (0, many_rows_js_1.manyRows)(pool, table, 60, { [number]: 'NULL' });
                let presses = 0;
                page.on('request', (request) => {
                    if (/^stepButton=/u.test(request.postData() ?? ''))
                        presses += 1;
                });
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_list`);
                await page
                    .getByRole('button', { name: /^Give numbers/u })
                    .click();
                await page.waitForLoadState('load');
                // The time of a press is used up at every look at the clock.
                const now = node_perf_hooks_1.performance.now.bind(node_perf_hooks_1.performance);
                let late = 0;
                const clock = sub.mock.method(node_perf_hooks_1.performance, 'now', () => now() + (late += 4_000));
                await page.getByRole('button', { name: 'Give numbers' }).click();
                await page
                    .getByText('1 record of “Jobs” still has no number.')
                    .waitFor({ timeout: 120_000 });
                clock.mock.restore();
                const last = await said();
                strict_1.default.match(last, /60 records got their number: J-0112 to J-0171\. 1 record was left out because records in their stage cannot be changed\..*1 record of “Jobs” still has no number\./u);
                // The button, the yes and the two parts after it.
                strict_1.default.equal(presses, 4);
                strict_1.default.deepEqual(await numberOf('Asked'), [null]);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
