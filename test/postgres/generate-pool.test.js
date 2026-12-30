"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-276 (estimate 101 s)
/**
 * GENERATE-POOL-1: as many people as the staff server has connections press
 * Generate charges at one moment. Each press holds one connection with its
 * transaction open; if it asked the pool for a second one, every press would
 * wait for another to finish and none would. Every read of the press is made
 * on the connection it holds.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pilot_composition_root_js_1 = require("../../apps/api/src/pilot-composition-root.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const held_session_fixture_js_1 = require("../helpers/held-session-fixture.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const staffPool = (0, pilot_composition_root_js_1.openStaffRuntimePool)('postgresql://north_star_runtime@none');
const PRESSES = staffPool.options.max;
(0, node_test_1.default)('as many Generate presses as the staff pool has connections all finish', { timeout: 900_000 }, async (t) => {
    await staffPool.end();
    strict_1.default.equal(PRESSES, 6);
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('generate-pool', {}, { daily: '30' }, async (w) => {
        const hires = async (name, count = PRESSES) => {
            const made = [];
            for (let n = 1; n <= count; n += 1)
                made.push(await w.service(`${name} ${String(n)}`));
            return made;
        };
        /** Press together, and let go only when every press is inside its own
         * transaction: they all wait for this lock on the coverage rows. */
        const together = async (what, press) => {
            const gate = await w.pool.connect();
            try {
                await gate.query('BEGIN');
                await gate.query('LOCK TABLE platform.billing_service_coverage IN EXCLUSIVE MODE');
                return await (0, pool_of_one_js_1.pressedTogether)(what, () => {
                    const presses = press();
                    const open = async () => {
                        const end = performance.now() + 15_000;
                        for (;;) {
                            const { rows } = await w.pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'
                        AND query LIKE '%billing_coverage_lock%'`);
                            if (rows[0].n === presses.length)
                                break;
                            if (performance.now() > end) {
                                await gate.query('COMMIT');
                                return `only ${String(rows[0].n)} presses waited`;
                            }
                            await new Promise((resolve) => setTimeout(resolve, 25));
                        }
                        await gate.query('COMMIT');
                        return 'opened';
                    };
                    return [...presses, open()];
                });
            }
            finally {
                await gate.query('ROLLBACK');
                gate.release();
            }
        };
        const drafted = async (made) => {
            for (const hire of made)
                strict_1.default.deepEqual((await hire.lines()).map(({ amount }) => Number(amount)), [210], 'a week was billed twice, or not at all');
        };
        await t.test('different records, one moment', async () => {
            const made = await hires('Crowd');
            strict_1.default.deepEqual(await together('Generate charges, pressed six times', () => made.map(({ hire }) => w.generate(hire.recordId))), [...made.map(() => 'succeeded'), 'opened']);
            await drafted(made);
        });
        await t.test('signed-in people, one moment', async () => {
            const made = await hires('Signed');
            const people = [];
            for (let n = 0; n < made.length; n += 1)
                people.push(await (0, held_session_fixture_js_1.signedIn)(w.pool, w.world.runtime, w.world.databaseUrl, w.world.databaseName));
            try {
                strict_1.default.deepEqual(await together('Generate charges by six signed-in people', () => made.map(({ hire }, n) => (0, billing_drafts_world_js_1.outcome)(people[n].world.invoke('custom_agreement_billing_generate', {
                    recordId: hire.recordId,
                    expectedRevision: hire.revision,
                })))), [...made.map(() => 'succeeded'), 'opened']);
            }
            finally {
                for (const person of people)
                    await person.close();
            }
            await drafted(made);
        });
        await t.test('one press on a pool of one connection', async () => {
            const [one] = await hires('Alone', 1);
            strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('Generate charges', () => w.generate(one.hire.recordId)), 'succeeded');
            const [line] = await one.lines();
            await w.dateNote(line.note);
            strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('issuing an invoice', () => w.issue(line.note, '210.00')), 'succeeded');
            strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('voiding an invoice', () => w.voidNote(line.note)), 'succeeded');
        });
        await t.test('an AI employee presses on a pool of one', async () => {
            const [one] = await hires('Employee', 1);
            const owner = {
                headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const { aiEmployees } = w.world.runtime;
            const rae = await aiEmployees.create(owner, 'Rae');
            await aiEmployees.assignRole(owner, rae, 'local-demo-full-release', null);
            const { entry } = await aiEmployees.open(owner, rae, agent_world_js_1.COMPANY);
            const { invoke } = (0, agent_world_js_1.worldOver)({ ...w.world.runtime, entry }, w.world.databaseName);
            strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('Generate charges by an AI employee', () => (0, billing_drafts_world_js_1.outcome)(invoke('custom_agreement_billing_generate', {
                recordId: one.hire.recordId,
                expectedRevision: one.hire.revision,
            }, { channel: 'AGENT' }))), 'succeeded');
            await drafted([one]);
        });
        await t.test('a session that ends inside the press', async () => {
            const [late] = await hires('Late', 1);
            const person = await (0, held_session_fixture_js_1.signedIn)(w.pool, w.world.runtime, w.world.databaseUrl, w.world.databaseName);
            const gate = await w.pool.connect();
            try {
                await w.pool.query(`UPDATE platform.staff_sessions
                  SET absolute_deadline = clock_timestamp() + interval '4 seconds'
                WHERE application_digest = $1`, [person.digest]);
                await gate.query('BEGIN');
                await gate.query('LOCK TABLE platform.billing_service_coverage IN EXCLUSIVE MODE');
                const pressed = (0, billing_drafts_world_js_1.outcome)(person.world.invoke('custom_agreement_billing_generate', {
                    recordId: late.hire.recordId,
                    expectedRevision: late.hire.revision,
                }));
                // It checked the session, and waits here until that has ended.
                const waits = async () => (await w.pool.query(`SELECT EXISTS(SELECT FROM pg_stat_activity
                            WHERE datname = current_database() AND wait_event_type = 'Lock'
                              AND query LIKE '%billing_coverage_lock%')
                          AND EXISTS(SELECT FROM platform.staff_sessions
                            WHERE application_digest = $1 AND absolute_deadline < clock_timestamp()) AS over`, [person.digest])).rows[0].over;
                const end = performance.now() + 15_000;
                while (!(await waits()) && performance.now() < end)
                    await new Promise((resolve) => setTimeout(resolve, 50));
                strict_1.default.ok(await waits(), 'the press never waited past its session');
                await gate.query('COMMIT');
                strict_1.default.match(await pressed, /staff session expired/u);
                strict_1.default.deepEqual(await late.lines(), [], 'an expired session still drafted charges');
            }
            finally {
                await gate.query('ROLLBACK');
                gate.release();
                await person.close();
            }
        });
        const url = new URL(w.world.databaseUrl);
        url.username = 'north_star_runtime';
        const context = () => (0, composed_application_runtime_js_1.trustedContext)({
            tenantId: w.tenant,
            environmentId: w.environment,
            principalId: w.world.runtime.identity.principalId,
        });
        const labels = async (label) => (await w.pool.query('SELECT FROM platform.tenant_fixture_records WHERE label = $1', [label])).rowCount;
        const add = (client, label) => client.query(`INSERT INTO platform.tenant_fixture_records(tenant_id, environment_id, id, label)
             VALUES ($1, $2, gen_random_uuid(), $3)`, [w.tenant, w.environment, label]);
        await t.test('a second connection is waited for, not for ever', async () => {
            const pool = (0, pilot_composition_root_js_1.openStaffRuntimePool)(url.href);
            try {
                let inside = 0;
                let all;
                const everybody = new Promise((resolve) => (all = resolve));
                const started = performance.now();
                const ended = await (0, pool_of_one_js_1.pressedTogether)('six saves that ask twice', () => Array.from({ length: PRESSES }, async () => {
                    const mine = await context();
                    return (0, request_context_js_1.withTrustedRequestTransaction)(pool, mine, async (c) => {
                        await add(c, 'asked twice');
                        if (++inside === PRESSES)
                            all();
                        await everybody;
                        // Not a read of this transaction: it needs its own.
                        await (0, request_context_js_1.withTrustedRequestTransaction)(pool, mine, (d) => d.query('SELECT 1'));
                    }).then(() => 'saved', (error) => error);
                }));
                strict_1.default.ok(performance.now() - started < 15_000);
                const refused = ended.filter((error) => error instanceof request_context_js_1.NoSpareConnectionError);
                // The first to stop waiting gives its connection to another.
                strict_1.default.ok(refused.length > 0, String(ended));
                strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(refused[0]), 'Many people are saving at once. Nothing was changed. Try again.');
                strict_1.default.equal(await labels('asked twice'), PRESSES - refused.length, 'a refused save left something behind');
                // What came late went back: the pool still serves everybody.
                await Promise.all(Array.from({ length: PRESSES }, async () => (0, request_context_js_1.withTrustedRequestTransaction)(pool, await context(), (c) => c.query('SELECT pg_sleep(0.2)'))));
                strict_1.default.equal(pool.idleCount, pool.totalCount);
            }
            finally {
                await pool.end();
            }
        });
        await t.test('a read on the held connection keeps nothing', async () => {
            const pool = (0, pilot_composition_root_js_1.openStaffRuntimePool)(url.href);
            const mine = await context();
            await w.pool.query('CREATE TABLE public.pool_rows(label text NOT NULL)');
            await w.pool.query('GRANT SELECT, INSERT, UPDATE ON public.pool_rows TO north_star_runtime');
            const put = (c, label) => c.query('INSERT INTO public.pool_rows VALUES ($1)', [label]);
            const free = () => w.pool.query(`SELECT FROM public.pool_rows
                WHERE label = 'looked at' FOR UPDATE NOWAIT`);
            try {
                await (0, request_context_js_1.withTrustedRequestTransaction)(pool, mine, (c) => put(c, 'looked at'));
                await (0, request_context_js_1.withTrustedRequestTransaction)(pool, mine, async (c) => {
                    const seen = await (0, request_context_js_1.readsOnHeldConnection)(pool, mine, c, () => Promise.all(['one', 'two'].map((name) => (0, request_context_js_1.withTrustedRequestCheck)(pool, mine, async (d) => {
                        await d.query("SELECT set_config('statement_timeout','9s',true)");
                        await d.query(`SELECT FROM public.pool_rows
                          WHERE label = 'looked at' FOR SHARE`);
                        await put(d, 'by a read');
                        await strict_1.default.rejects(free(), { code: '55P03' });
                        // A read inside a read, side by side with another.
                        return (0, request_context_js_1.withTrustedRequestRead)(pool, mine, async (e) => {
                            await e.query('SELECT 1');
                            return name;
                        });
                    }))));
                    strict_1.default.deepEqual(seen, ['one', 'two']);
                    await free().catch(() => strict_1.default.fail('a read kept its row locks after it ended'));
                    // A read that fails leaves the holder able to go on.
                    await strict_1.default.rejects((0, request_context_js_1.readsOnHeldConnection)(pool, mine, c, () => (0, request_context_js_1.withTrustedRequestRead)(pool, mine, (d) => d.query('SELECT 1/0'))), { code: '22012' });
                    const { rows } = await c.query("SELECT current_setting('statement_timeout') AS bound");
                    strict_1.default.equal(rows[0].bound, '0');
                    strict_1.default.equal(pool.totalCount, 1);
                    // Clocked hours are added up in one snapshot, which this
                    // transaction cannot give: that read needs its own connection
                    // and waits for it no longer than any other.
                    pool.options.max = 1;
                    await strict_1.default.rejects((0, pool_of_one_js_1.pressedTogether)('hours added up in a held transaction', () => [
                        (0, request_context_js_1.readsOnHeldConnection)(pool, mine, c, () => (0, request_context_js_1.withReadSnapshot)(pool, () => (0, request_context_js_1.withTrustedRequestRead)(pool, mine, (d) => d.query('SELECT 1')))),
                    ]), request_context_js_1.NoSpareConnectionError);
                    await c.query('SELECT 1');
                });
                const { rowCount } = await w.pool.query("SELECT FROM public.pool_rows WHERE label = 'by a read'");
                strict_1.default.equal(rowCount, 0, 'a read left a write behind');
            }
            finally {
                await pool.end();
            }
        });
    });
});
