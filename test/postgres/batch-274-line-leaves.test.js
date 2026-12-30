"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-568 (estimate 240 s)
/**
 * BATCH-274: a unit that is taken off its order (SEVERAL-UNITS-1) and the
 * collection that follows it (RECORD-FOLLOWS-1). The page says both before one
 * yes: 270.00 comes off the draft and the collection is called off. A
 * collection that has left keeps the unit on the order.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_follower_steps_js_1 = require("../helpers/line-follower-steps.js");
const let_go_js_1 = require("../helpers/let-go.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const two_connections_js_1 = require("../helpers/two-connections.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const START = '2027-06-01T09:00';
(0, node_test_1.default)('a unit leaves its order', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-274-line-leaves', [...several_units_js_1.OPEN_STEPS, ...line_follower_steps_js_1.collectionSteps], async (w) => {
    const s = await (0, several_units_js_1.openOrders)(w);
    const { runtime } = w.app;
    const post = async (url, values) => {
        const answer = await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { ...MANAGER.headers, origin: url.origin },
            body: new URLSearchParams(values),
        });
        return { status: answer.status, html: await answer.text() };
    };
    const plain = (html) => html.replace(/<[^>]+>|\s+/gu, ' ').replace(/\s+/gu, ' ');
    /** Save on the unit's page, with the yes to what follows. */
    const stops = async (line, day) => (0, press_followed_js_1.pressFollowed)(w.world.runtime, `${proof_world_js_1.N}operation.${several_units_js_1.UNIT}_update`, {
        ...(await w.onRecord(several_units_js_1.UNIT, line)),
        patch: { [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_stops_on`)]: day },
    });
    /** The collections of a unit, as they are stored. */
    const collections = async (line) => {
        const [first] = await w.world.list(`${proof_world_js_1.N}query.${line_follower_steps_js_1.COLLECTION}_list`);
        if (!first)
            return [];
        const { rows } = await w.pool.query(`SELECT to_jsonb(f) AS row FROM ${await tableOf(w.pool, first.recordId)} f WHERE to_jsonb(f)::text LIKE '%' || $1 || '%'`, [line]);
        return rows.map(({ row }) => ({
            recordId: String(row.record_id),
            stage: Object.values(row)
                .map(String)
                .find((v) => v.includes(':state.'))
                .split(`${line_follower_steps_js_1.COLLECTION}_`)[1],
        }));
    };
    const stageOf = async (line) => (await collections(line)).map(({ stage }) => stage);
    /** “Remove” on the page of the unit: what it says before the yes. */
    const remove = async (line) => {
        const url = w.urlOf(several_units_js_1.UNIT, line);
        const asked = await post(url, {
            operationId: `${proof_world_js_1.N}operation.${several_units_js_1.UNIT}_archive`,
            recordId: line,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            expectedRevision: String(await w.revision(several_units_js_1.UNIT, line)),
        });
        // The page has other forms; the one with the grant is the yes.
        const form = asked.html
            .split('<form')
            .find((one) => one.includes('name="confirmationGrant"')) ?? '';
        const fields = Object.fromEntries([
            ...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/gu),
        ].map(([, name, value]) => [
            name,
            value.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
        ]));
        return {
            said: plain(asked.html),
            yes: () => post(url, fields),
        };
    };
    await w.clock('2027-05-31T09:00');
    const priced = await s.order(s.alder, 'Prices');
    await s.prices((await priced.unit(START, (0, proof_hire_price_js_1.later)(START, 1))).line);
    /** Two units, 270.00 and 450.00 on one draft, each with a collection. */
    const drafted = async (start) => {
        await w.clock((0, proof_hire_price_js_1.later)(start, -1));
        const o = await s.ordered([start, (0, proof_hire_price_js_1.later)(start, 3)], [start, (0, proof_hire_price_js_1.later)(start, 5)]);
        const [a, b] = o.units.map(({ line }) => line);
        await w.clock(start);
        for (const unit of o.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 3));
        await o.units[0].back();
        await w.clock((0, proof_hire_price_js_1.later)(start, 5));
        await o.units[1].back();
        await stops(a, (0, proof_hire_price_js_1.later)(start, 3).slice(0, 10));
        await stops(b, (0, proof_hire_price_js_1.later)(start, 5).slice(0, 10));
        strict_1.default.equal(await s.generate(o.id), 'succeeded');
        strict_1.default.deepEqual([await s.cents(a), await s.cents(b)], [['27000'], ['45000']]);
        strict_1.default.deepEqual([await stageOf(a), await stageOf(b)], [['planned'], ['planned']]);
        return { id: o.id, a, b };
    };
    await t.test('one yes: 270.00 comes off the draft and the collection is called off', async () => {
        const { a, b } = await drafted(START);
        const { said, yes } = await remove(a);
        strict_1.default.match(said, /CAD 270\.00\. That charge is taken off/u);
        strict_1.default.match(said, /Collections .* is called off/u);
        strict_1.default.deepEqual([await s.cents(a), await stageOf(a)], [['27000'], ['planned']], 'something was done before the yes');
        const done = await yes();
        strict_1.default.ok(done.status < 400, plain(done.html).slice(0, 900));
        strict_1.default.deepEqual([await s.cents(a), await stageOf(a)], [[], ['not_needed']]);
        strict_1.default.deepEqual([await s.cents(b), await stageOf(b)], [['45000'], ['planned']]);
    });
    await t.test('a collection that has left: the unit stays, and so does its charge', async () => {
        const { a } = await drafted('2027-07-01T09:00');
        const [job] = await collections(a);
        await w.move(line_follower_steps_js_1.COLLECTION, job.recordId, 'leave');
        const { said } = await remove(a);
        strict_1.default.match(said, /is started already, so it stays as it is.* is not removed\. Nothing was saved\./u);
        strict_1.default.deepEqual([await s.cents(a), await stageOf(a)], [['27000'], ['under_way']]);
    });
    await t.test('an invoice that was void: the unit comes off the draft made after it, and the void one keeps its line', async () => {
        const { id, a, b } = await drafted('2027-07-20T09:00');
        const [first] = await s.invoicesOf(a, b);
        strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, first, '2027-07-25'), 'succeeded');
        await (0, let_go_js_1.voided)(w.world, several_units_js_1.INVOICE, first);
        strict_1.default.equal(await s.generate(id), 'succeeded');
        const [second] = await s.invoicesOf(a, b);
        strict_1.default.notEqual(second, first);
        const { said, yes } = await remove(a);
        strict_1.default.match(said, /CAD 270\.00\. That charge is taken off/u);
        const done = await yes();
        strict_1.default.ok(done.status < 400, plain(done.html).slice(0, 900));
        const amounts = async (invoice) => (await s.said(invoice)).map((line) => line.split(' = ')[1]);
        strict_1.default.deepEqual(await amounts(second), ['450.00']);
        strict_1.default.deepEqual((await amounts(first)).sort(), [
            '270.00',
            '450.00',
        ]);
        strict_1.default.deepEqual(await stageOf(a), ['not_needed']);
    });
    /** A removal that waits for what `held` takes on a connection of its own;
     * `free`: what that one can still take, as the other writer goes on. */
    const beside = async (start, held, free) => {
        const { id, a } = await drafted(start);
        const [charge] = await w.charges(a, several_units_js_1.INVOICE);
        const of = {
            order: id,
            line: a,
            draft: charge.invoice,
            billed: charge.line,
        };
        const { yes } = await remove(a);
        const context = await runtime.entry.run(MANAGER, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view)));
        const { host, port, database } = w.pool.options;
        const login = new pg_1.default.Pool({
            host,
            port,
            database,
            user: 'north_star_runtime',
            max: 3,
        });
        const stopped = async () => (await w.pool.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n;
        const before = await stopped();
        try {
            const g = await (0, two_connections_js_1.openWriter)(login, w.pool, context);
            await held(g, of);
            const gone = yes();
            await (0, two_connections_js_1.untilItWaits)(async () => (await w.pool.query(`SELECT 1 FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0`)).rowCount > 0, gone).catch(async (error) => {
                const ended = await Promise.race([
                    gone,
                    new Promise((r) => setTimeout(r, 500, null)),
                ]);
                throw new Error(`${String(error)}: ${ended ? plain(ended.html).slice(0, 700) : 'still open'}`);
            });
            await free(g, of);
            await g.commit();
            const done = await gone;
            strict_1.default.ok(done.status < 400, plain(done.html).slice(0, 900));
            strict_1.default.deepEqual([await s.cents(a), await stageOf(a)], [[], ['not_needed']]);
            strict_1.default.equal(await stopped(), before, 'PostgreSQL ended one of them');
        }
        finally {
            await (0, two_connections_js_1.endWriters)();
            await login.end();
        }
        return of;
    };
    const rowOf = async (g, record, lock) => {
        for (const table of await tablesOf(w.pool, record)) {
            const got = await g.step((c) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(c, () => c.query(`SELECT FROM ${table} WHERE record_id=$1 ${lock}`, [
                record,
            ])));
            strict_1.default.equal(got.rowCount, 1, `${lock}: somebody holds it`);
        }
    };
    await t.test('beside Generate, which holds the order and then its lines: the removal waits and holds none of them', async () => {
        await beside('2027-08-03T09:00', (g, { order }) => g.step((c) => c.query('SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)', [
            agent_world_js_1.COMPANY,
            `${proof_world_js_1.N}entity.${several_units_js_1.ORDER}`,
            order,
            `${proof_world_js_1.N}operation.${several_units_js_1.ORDER}_billing_generate`,
        ])), async (g, { line, order }) => {
            for (const record of [line, order])
                await rowOf(g, record, 'FOR SHARE SKIP LOCKED');
        });
    });
    // ADR-0094 point 9: an existing line, then the company, then the header.
    await t.test('beside a line typed on its draft, or lines filled in: company, then draft', async () => {
        const { draft } = await beside('2027-09-06T09:00', (g) => rowOf(g, agent_world_js_1.COMPANY, 'FOR NO KEY UPDATE'), (g, of) => rowOf(g, of.draft, 'FOR UPDATE SKIP LOCKED'));
        await w.create(`${several_units_js_1.INVOICE}_lines`, { line_number: '99', item: 'Care plan', amount: '90' }, { parent: draft });
    });
    await t.test('beside an edit of its line on the draft: that line, then the draft', async () => {
        await beside('2027-10-04T09:00', (g, { billed }) => rowOf(g, billed, 'FOR NO KEY UPDATE'), (g, of) => rowOf(g, of.draft, 'FOR NO KEY UPDATE SKIP LOCKED'));
    });
}));
/** Every table that has a row of this record. */
async function tablesOf(pool, id) {
    const { rows } = await pool.query(`SELECT table_name AS name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND column_name='record_id'`);
    const found = [];
    for (const { name } of rows) {
        const table = `north_star_module."${name}"`;
        const { rowCount } = await pool.query(`SELECT FROM ${table} WHERE record_id=$1`, [id]);
        if (rowCount)
            found.push(table);
    }
    strict_1.default.ok(found.length, 'no table holds the record');
    return found;
}
const tableOf = async (pool, id) => (await tablesOf(pool, id))[0];
