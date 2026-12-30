"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-43 (estimate 708 s)
/**
 * EVERY-LINKED-1 on PostgreSQL: a job is closed only when every task that
 * links to it is done, and it stays so. Also with checks as its own lines, by
 * every way an open one could come onto a closed job, and at the same moment
 * in both orders. What was open before the rule is not trapped.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const record_stays_fixture_js_1 = require("../helpers/record-stays-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const FINISHED = /^The Job record this Task record belongs to is finished, and it was finished only because every one on it was Done\. So one that is not cannot be added or reopened there now\. Nothing was changed\./u;
(0, node_test_1.default)('a closed job keeps no open task and no open check, by any way', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('record-stays', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = { databaseUrl, tenantSlug: 'record-stays' };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
            };
            await ship(record_stays_fixture_js_1.types);
            await ship(record_stays_fixture_js_1.step);
            await ship(record_stays_fixture_js_1.total);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const revision = async (type, id) => (await world.read(type, id)).revision;
            const job = async (name) => (await world.create(record_stays_fixture_js_1.JOB, { name })).recordId;
            const task = async (name, of) => (await world.create(record_stays_fixture_js_1.TASK, { name }, of ? { job: of } : {}))
                .recordId;
            const once = async (type, id, action) => world.invoke(`${type}_action_${action}`, {
                recordId: id,
                expectedRevision: await revision(type, id),
            });
            /** As a person does who reads "Try again": something of the system
             * may hold a row for a moment. The races press once. */
            const move = async (type, id, action) => {
                for (let left = 5;; left -= 1)
                    try {
                        return await once(type, id, action);
                    }
                    catch (error) {
                        if (!left || !/Try again\.$/u.test(error.message))
                            throw error;
                        await new Promise((again) => setTimeout(again, 200));
                    }
            };
            const done = async (name, of) => {
                const id = await task(name, of);
                await move(record_stays_fixture_js_1.TASK, id, 'start');
                await move(record_stays_fixture_js_1.TASK, id, 'finish');
                return id;
            };
            const said = (run) => run.then(() => 'done', (error) => error.message);
            /** An action with a step of its own is reviewed, then confirmed. */
            const pages = (0, booking_edges_world_js_1.edgesOver)(world);
            const both = async (id) => pages.confirm(record_stays_fixture_js_1.TASK, 'reopen_both', await pages.review(record_stays_fixture_js_1.TASK, id, 'reopen_both'));
            const stage = async (type, id) => String((await world.read(type, id)).values[`${record_stays_fixture_js_1.NS}:derived_state_field.machine.${type}`]).split(`state.${type}_`)[1];
            /** Where a record that stands in this stage is stored. */
            const rowOf = async (on, id, at) => {
                const { rows } = await on.query(`SELECT table_name AS name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
                for (const { name } of rows) {
                    const table = `north_star_module."${name}"`;
                    const found = await on.query(`SELECT key AS name FROM ${table} j, jsonb_each_text(to_jsonb(j)) WHERE j.record_id=$1 AND value LIKE '%_' || $2`, [id, at]);
                    if (found.rows[0])
                        return { table, column: found.rows[0].name };
                }
                throw new Error(`${id} is stored nowhere`);
            };
            // Before the rule: this job was closed with an open task on it.
            const old = await job('Old job');
            const oldTask = await task('Old task', old);
            await move(record_stays_fixture_js_1.JOB, old, 'close');
            await ship(record_stays_fixture_js_1.lineRule);
            // The owner makes this rule by clicking, on Customize's own form.
            const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
            try {
                await o.visit(`${app.baseUrl}/?customize`);
                const form = page.locator('form').filter({
                    has: page.locator('legend').filter({
                        hasText: 'Job waits for every Task record',
                    }),
                });
                strict_1.default.equal(await form.count(), 1);
                await form.evaluate((element) => {
                    for (let at = element; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                await form.locator('select[name="operationId"]').selectOption({
                    label: 'Close (to Closed)',
                });
                for (const label of [
                    /^\s*Done\s*$/u,
                    /A Job without any Task record may still go ahead/u,
                    /^\s*Keep it so: once a Job is finished by this action/u,
                ])
                    await form
                        .locator('label')
                        .filter({ hasText: label })
                        .locator('input')
                        .check();
                await Promise.all([
                    page.waitForEvent('load', { timeout: 120_000 }),
                    form
                        .getByRole('button', { name: 'Add rule on an action' })
                        .click({ timeout: 120_000 }),
                ]);
                const preview = await o.text();
                strict_1.default.match(preview, /Close on Job is refused while a Task record that links to it is not Done\./u);
                strict_1.default.match(preview, /A Job that no Task record links to is not affected\./u);
                strict_1.default.match(preview, /And it stays so: while a Job is in the stage/u);
                await o.press('Approve', 120_000);
                await o.press('Activate now', 300_000);
            }
            finally {
                await close();
            }
            await t.test('an open task is named, with how many more; none at all does not block', async () => {
                const one = await job('Job 1');
                const names = ['A', 'B', 'C', 'D', 'E'];
                for (const name of names)
                    await task(`Task ${name}`, one);
                const answer = await said(move(record_stays_fixture_js_1.JOB, one, 'close'));
                strict_1.default.match(answer, /^Close is not possible now\. (?:Task Task [A-E] is Planned, ){2}Task Task [A-E] is Planned, and 2 more\. Every Task record that links to Job 1 must be Done\. Nothing was changed\.$/u);
                strict_1.default.equal(await stage(record_stays_fixture_js_1.JOB, one), 'open');
                const empty = await job('Job 2');
                strict_1.default.equal(await said(move(record_stays_fixture_js_1.JOB, empty, 'close')), 'done');
            });
            await t.test('after it closed: made, reopened, brought back and stepped are refused; a finished one may come', async () => {
                const one = await job('Job 3');
                const finished = await done('Task done', one);
                const away = await task('Task away', one);
                const at = await revision(record_stays_fixture_js_1.TASK, away);
                await world.invoke(`${record_stays_fixture_js_1.TASK}_archive`, {
                    recordId: away,
                    expectedRevision: at,
                });
                await move(record_stays_fixture_js_1.JOB, one, 'close');
                strict_1.default.match(await said(task('Task late', one)), FINISHED, 'an open task was made on a closed job');
                strict_1.default.match(await said(move(record_stays_fixture_js_1.TASK, finished, 'redo')), FINISHED, 'a task of a closed job was reopened');
                strict_1.default.match(await said(world.invoke(`${record_stays_fixture_js_1.TASK}_restore`, {
                    recordId: away,
                    expectedRevision: at + 1,
                })), FINISHED);
                strict_1.default.equal(await stage(record_stays_fixture_js_1.TASK, finished), 'done');
                // One stage on it is the same: the job came there by closing.
                await move(record_stays_fixture_js_1.JOB, one, 'invoice');
                strict_1.default.match(await said(task('Task later', one)), FINISHED);
                // A dropped job was never closed, and nobody asked it for more.
                const dropped = await job('Job 4');
                await move(record_stays_fixture_js_1.JOB, dropped, 'drop');
                strict_1.default.equal(await said(task('Task there', dropped)), 'done');
            });
            await t.test('merging two jobs never brings an open task onto a closed one', async () => {
                const [closed, open] = [
                    await job('Job kept'),
                    await job('Job open'),
                ];
                const waiting = await task('Task waiting', open);
                await move(record_stays_fixture_js_1.JOB, closed, 'close');
                const blockers = async (duplicateId) => {
                    const answer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordMerges.preview(view, {
                        entityId: (0, record_stays_fixture_js_1.entity)(record_stays_fixture_js_1.JOB),
                        duplicateId,
                        keepId: closed,
                    }));
                    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
                    strict_1.default.equal(answer.confirmation, null);
                    return answer.blockers.flatMap((group) => group.shown.map((one) => one.recordId));
                };
                strict_1.default.ok((await blockers(open)).includes(waiting), 'a job with an open task was merged into a closed one');
                // Closed itself, with a task open on it from before the rule.
                strict_1.default.ok((await blockers(old)).includes(oldTask), 'an open task went along with its job into a closed one');
            });
            await t.test('"Reopen both" takes the job back in the same press; a task open before the rule is not trapped', async () => {
                const one = await job('Job 5');
                const finished = await done('Task done', one);
                await move(record_stays_fixture_js_1.JOB, one, 'close');
                await both(finished);
                strict_1.default.equal(await stage(record_stays_fixture_js_1.JOB, one), 'open');
                strict_1.default.equal(await stage(record_stays_fixture_js_1.TASK, finished), 'doing');
                const noted = await world.invoke(`${record_stays_fixture_js_1.TASK}_update`, {
                    recordId: oldTask,
                    expectedRevision: await revision(record_stays_fixture_js_1.TASK, oldTask),
                    patch: { [(0, record_stays_fixture_js_1.field)(`${record_stays_fixture_js_1.TASK}_notes`)]: 'Still to do' },
                });
                strict_1.default.equal(noted.outcome, 'succeeded');
                strict_1.default.equal(await said(move(record_stays_fixture_js_1.TASK, oldTask, 'start')), 'done', 'a task that was open before the rule is trapped');
                await move(record_stays_fixture_js_1.TASK, oldTask, 'finish');
                strict_1.default.match(await said(move(record_stays_fixture_js_1.TASK, oldTask, 'redo')), FINISHED);
            });
            await t.test('a check that is a line of the job: named when open, and not reopened once it is closed', async () => {
                const one = await job('Job 6');
                const line = await world.create(record_stays_fixture_js_1.CHECK, { line_number: '1', check: 'Brakes', minutes: '5' }, { parent: one });
                strict_1.default.match(await said(move(record_stays_fixture_js_1.JOB, one, 'close')), /^Close is not possible now\. line 1 \(Brakes\) is To do\. Stage must be Passed\. Nothing was changed\.$/u);
                await move(record_stays_fixture_js_1.CHECK, line.recordId, 'pass');
                await move(record_stays_fixture_js_1.JOB, one, 'close');
                strict_1.default.match(await said(move(record_stays_fixture_js_1.CHECK, line.recordId, 'fail')), /^The Job record this Checks record belongs to is finished, and it was finished only because every one on it was Passed\./u, 'a check of a closed job was opened again');
                await move(record_stays_fixture_js_1.JOB, one, 'take_back');
                strict_1.default.equal(await said(move(record_stays_fixture_js_1.CHECK, line.recordId, 'fail')), 'done');
            });
            await t.test('by clicking: Close says which task is open', async () => {
                const one = await job('Clicked job');
                await task('Clicked task', one);
                const { o, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
                try {
                    await o.home();
                    await o.sidebar('Job');
                    await o.open('Clicked job');
                    await o.press('Close');
                    await o.press('Confirm Close');
                    const shown = await o.text();
                    strict_1.default.match(shown, /Task Clicked task is Planned\. Every Task record that links to Clicked job must be Done\./u);
                    strict_1.default.equal(await stage(record_stays_fixture_js_1.JOB, one), 'open');
                }
                finally {
                    await close();
                }
            });
            await t.test('at the same moment, whichever comes first: never a closed job with an open task', async () => {
                for (let n = 0; n < 24; n += 1) {
                    const one = await job(`Race ${String(n)}`);
                    const finished = await done(`Race task ${String(n)}`, one);
                    // Each time one of them starts a little later than the other.
                    const after = (ms) => new Promise((done) => setTimeout(done, ms));
                    const [closed, other] = await Promise.all([
                        after(n % 4 < 2 ? 0 : 25 * (n % 3)).then(() => said(once(record_stays_fixture_js_1.JOB, one, 'close'))),
                        after(n % 4 < 2 ? 25 * (n % 3) : 0).then(() => n % 2
                            ? said(task(`New ${String(n)}`, one))
                            : said(once(record_stays_fixture_js_1.TASK, finished, 'redo'))),
                    ]);
                    for (const answer of [closed, other])
                        strict_1.default.doesNotMatch(String(answer), /deadlock|could not serialize|current transaction/iu);
                    const isClosed = (await stage(record_stays_fixture_js_1.JOB, one)) === 'closed';
                    const open = [closed, other].filter((x) => x === 'done').length;
                    strict_1.default.ok(!(isClosed && open === 2), `both went through: ${String(closed)} | ${String(other)}`);
                }
                // And plainly one after the other, on a machine of any speed.
                for (const how of ['made', 'reopened']) {
                    const one = await job(`Race after, ${how}`);
                    const finished = await done(`Race task after, ${how}`, one);
                    await move(record_stays_fixture_js_1.JOB, one, 'close');
                    const other = await said(how === 'made'
                        ? task('New after', one)
                        : once(record_stays_fixture_js_1.TASK, finished, 'redo'));
                    strict_1.default.notEqual(other, 'done', `both went through: ${how}`);
                }
            });
            await t.test('a task made or reopened while the job closes waits for it, and is then refused', async () => {
                const one = await job('Job 7');
                const finished = await done('Task finished', one);
                const holder = new pg_1.default.Client({ connectionString: databaseUrl });
                await holder.connect();
                try {
                    const { table, column } = await rowOf(holder, one, 'open');
                    // FIXTURE: Close, stopped between its write and its commit.
                    await holder.query('BEGIN');
                    await holder.query(`UPDATE ${table} SET "${column}" = '${record_stays_fixture_js_1.NS}:state.${record_stays_fixture_js_1.JOB}_closed', revision = revision + 1 WHERE record_id=$1`, [one]);
                    const late = said(task('Task in between', one));
                    const redone = said(move(record_stays_fixture_js_1.TASK, finished, 'redo'));
                    const waits = () => new Promise((done) => setTimeout(() => done('waits'), 1500));
                    strict_1.default.equal(await Promise.race([late, waits()]), 'waits');
                    strict_1.default.equal(await Promise.race([redone, waits()]), 'waits', 'a task was reopened without waiting for the job that closes');
                    await holder.query('COMMIT');
                    strict_1.default.match(await late, FINISHED);
                    strict_1.default.match(await redone, FINISHED);
                }
                finally {
                    await holder.end();
                }
            });
            await t.test('a job is not closed over a task that is being reopened: Close waits, or says to try again', async () => {
                const one = await job('Job 7b');
                const finished = await done('Task finished 7b', one);
                const holder = new pg_1.default.Client({ connectionString: databaseUrl });
                await holder.connect();
                try {
                    const { table, column } = await rowOf(holder, finished, 'done');
                    // FIXTURE: Redo, stopped between its write and its commit.
                    await holder.query('BEGIN');
                    await holder.query(`UPDATE ${table} SET "${column}" = '${record_stays_fixture_js_1.NS}:state.${record_stays_fixture_js_1.TASK}_planned', revision = revision + 1 WHERE record_id=$1`, [finished]);
                    const closing = said(once(record_stays_fixture_js_1.JOB, one, 'close'));
                    await Promise.race([
                        closing,
                        new Promise((done) => setTimeout(done, 1500)),
                    ]);
                    await holder.query('COMMIT');
                    strict_1.default.notEqual(await closing, 'done', 'a job was closed over a task that was being reopened');
                    strict_1.default.equal(await stage(record_stays_fixture_js_1.JOB, one), 'open');
                    strict_1.default.match(await said(move(record_stays_fixture_js_1.JOB, one, 'close')), /Task Task finished 7b is Planned\./u);
                }
                finally {
                    await holder.end();
                }
            });
            await t.test('two people save two tasks of one open job at once', async () => {
                const one = await job('Job 8');
                strict_1.default.deepEqual(await Promise.all(['x', 'y', 'z'].map((n) => said(task(`Task ${n}`, one)))), ['done', 'done', 'done']);
                const pair = await job('Job 9');
                const two = await Promise.all([
                    done('Pair 1', pair),
                    done('Pair 2', pair),
                ]);
                await move(record_stays_fixture_js_1.JOB, pair, 'close');
                const answers = await Promise.all(two.map((id) => said(both(id))));
                for (const answer of answers)
                    strict_1.default.doesNotMatch(answer, /deadlock/iu, answers.join(' | '));
                strict_1.default.equal(await stage(record_stays_fixture_js_1.JOB, pair), 'open');
                // Checks also write the job: its total. Two at once wait, no more.
                const summed = await job('Job 10');
                const add = (n) => world.create(record_stays_fixture_js_1.CHECK, { line_number: n, check: `Check ${n}`, minutes: '15' }, { parent: summed });
                const [first, second] = await Promise.all([add('1'), add('2')]);
                const passed = await Promise.all([first, second].map(({ recordId }) => said(move(record_stays_fixture_js_1.CHECK, recordId, 'pass'))));
                for (const answer of passed)
                    strict_1.default.doesNotMatch(answer, /deadlock/iu, passed.join(' | '));
                strict_1.default.equal((await world.read(record_stays_fixture_js_1.JOB, summed)).values[(0, record_stays_fixture_js_1.field)(`${record_stays_fixture_js_1.JOB}_minutes_in_all`)], '30');
            });
            await t.test('without the rule, after a rollback, a task may come again', async () => {
                const one = await job(`Job ${(0, node_crypto_1.randomUUID)().slice(0, 4)}`);
                await move(record_stays_fixture_js_1.JOB, one, 'close');
                strict_1.default.match(await said(task('Refused', one)), FINISHED);
                await opened.service.rollback();
                strict_1.default.equal(await said(task('Allowed', one)), 'done');
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
