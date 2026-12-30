"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitRun = unitRun;
/**
 * SEVERAL-UNITS-1, slices 2a and 2b on PostgreSQL: two people at one order, the
 * daily run, and a deposit of the order beside the charges of its units.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const prepared_bills_js_1 = require("./prepared-bills.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_world_js_1 = require("./proof-world.js");
const request_deadline_js_1 = require("../../packages/runtime/src/request-deadline.js");
const several_units_js_1 = require("./several-units.js");
const two_connections_js_1 = require("./two-connections.js");
async function unitRun(t, w, orders) {
    const { ordered, cents, invoicesOf, generate } = orders;
    await t.test('two people press at once: one draft of 720.00', async () => {
        const start = '2027-07-01T09:00';
        await w.clock('2027-06-30T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 3)], [start, (0, proof_hire_price_js_1.later)(start, 5)]);
        await w.clock(start);
        for (const unit of o.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 3));
        await o.units[0].back();
        await w.clock((0, proof_hire_price_js_1.later)(start, 5));
        await o.units[1].back();
        strict_1.default.deepEqual(await Promise.all([generate(o.id), generate(o.id), generate(o.id)]), ['succeeded', 'succeeded', 'succeeded']);
        const lines = o.units.map((unit) => unit.line);
        strict_1.default.deepEqual([await cents(lines[0]), await cents(lines[1])], [['27000'], ['45000']]);
        strict_1.default.equal((await invoicesOf(...lines)).length, 1);
    });
    await t.test('the daily run: one draft for each day a period ends', async () => {
        const start = '2027-09-01T09:00';
        await w.clock('2027-08-31T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 80)], ['2027-09-01T09:10', (0, proof_hire_price_js_1.later)(start, 80)], ['2027-09-03T09:00', (0, proof_hire_price_js_1.later)(start, 80)]);
        for (const [k, at] of [
            start,
            '2027-09-01T09:10',
            '2027-09-03T09:00',
        ].entries()) {
            await w.clock(at);
            await o.units[k].out();
        }
        const p = await (0, prepared_bills_js_1.preparing)(w);
        try {
            const { scheduleId } = await p.setUp(await p.owner(), several_units_js_1.ORDER);
            await w.clock((0, proof_hire_price_js_1.later)('2027-09-01T09:05', 28));
            await p.run(scheduleId);
            const [x, y, z] = o.units.map((unit) => unit.line);
            strict_1.default.deepEqual([(await cents(x)).length, (await cents(y)).length], [1, 0]);
            // Ten minutes later the second one is due too: on the draft of that day.
            await w.clock((0, proof_hire_price_js_1.later)('2027-09-01T12:00', 31));
            await p.run(scheduleId);
            strict_1.default.deepEqual([await cents(x), await cents(y), await cents(z)], [['252000'], ['252000'], ['252000']]);
            strict_1.default.deepEqual([(await invoicesOf(x, y)).length, (await invoicesOf(x, y, z)).length], [1, 2], JSON.stringify(await p.itemsOf(scheduleId, o.id)));
            // The second period, and two people who issue both drafts at once.
            await w.clock((0, proof_hire_price_js_1.later)('2027-09-01T12:00', 56));
            await p.run(scheduleId);
            const both = await invoicesOf(x, y);
            strict_1.default.equal(both.length, 2);
            strict_1.default.deepEqual(await Promise.all(both.map((id) => w.issue(several_units_js_1.INVOICE, id, (0, proof_hire_price_js_1.later)(start, 56).slice(0, 10)))), ['succeeded', 'succeeded']);
        }
        finally {
            await p.close();
        }
    });
    const { host, port, database } = w.pool.options;
    const runtime = new pg_1.default.Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
        max: 4,
    });
    const { context, release } = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve({
        context: (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view),
        release: view.release.releaseId,
    }));
    /** The table that holds a record. */
    const tableOf = async (id) => {
        const { rows } = await w.pool.query(`SELECT DISTINCT table_name AS name FROM information_schema.columns
        WHERE table_schema='north_star_module' AND column_name='record_id'`);
        for (const { name } of rows)
            if ((await w.pool.query(`SELECT FROM north_star_module."${name}" WHERE record_id=$1`, [id])).rowCount)
                return name;
        throw new Error('no table holds the record');
    };
    await t.test('a unit that comes back while its order is billed: nothing is drafted from what was read before', async () => {
        const start = '2027-11-01T09:00';
        await w.clock('2027-10-31T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 60)], [start, (0, proof_hire_price_js_1.later)(start, 60)]);
        const lines = o.units.map((unit) => unit.line);
        await w.clock(start);
        for (const unit of o.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 1));
        await o.units[0].back();
        strict_1.default.equal(await generate(o.id), 'succeeded');
        const [draft] = await invoicesOf(...lines);
        await w.clock((0, proof_hire_price_js_1.later)(start, 29));
        const table = await tableOf(draft);
        // Generate has read every use when it asks for the draft that stands.
        const holds = await (0, two_connections_js_1.openWriter)(runtime, w.pool, context);
        try {
            await holds.step((c) => (0, two_connections_js_1.holdRecord)(c, table, draft, 'FOR UPDATE'));
            const press = generate(o.id);
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), press);
            await o.units[1].back();
            await holds.undo();
            strict_1.default.match(await press, /changed/iu);
        }
        finally {
            await (0, two_connections_js_1.endWriters)();
        }
        strict_1.default.deepEqual(await Promise.all(lines.map(cents)), [['9000'], []]);
        strict_1.default.equal(await generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await cents(lines[0]), ['9000']);
        strict_1.default.equal((await cents(lines[1])).length, 1);
    });
    await t.test('which units were out is told only to whoever may see the prices, in that company', async () => {
        const o = await ordered(['2027-12-02T09:00', '2027-12-05T09:00']);
        const p = await (0, prepared_bills_js_1.preparing)(w);
        const read = (as, company = agent_world_js_1.COMPANY) => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, as, (client) => client.query('SELECT * FROM platform.billing_used_units($1,$2,$3,$4)', [release, company, several_units_js_1.GENERATE, [o.units[0].line]])).then(({ rowCount }) => rowCount, (error) => error.code);
        try {
            await w.clock('2027-12-02T09:00');
            await o.units[0].out();
            strict_1.default.equal(await read(context), 1);
            const nobody = await p.stranger();
            strict_1.default.equal(await read(nobody.context), '42501');
            const other = '00000000-0000-4000-8000-0000000000b2';
            strict_1.default.notEqual(await read(context, other), 1);
        }
        finally {
            await p.close();
        }
    });
    await t.test('every press takes the row of the order first, so the second finds the draft of the first', async () => {
        const start = '2027-12-12T09:00';
        await w.clock('2027-12-11T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 1)]);
        await w.clock(start);
        await o.units[0].out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 1));
        await o.units[0].back();
        const other = await (0, two_connections_js_1.openWriter)(runtime, w.pool, context);
        try {
            await other.step((c) => c.query('SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)', [
                agent_world_js_1.COMPANY,
                `northstar.app:entity.${several_units_js_1.ORDER}`,
                o.id,
                several_units_js_1.GENERATE,
            ]));
            const press = generate(o.id);
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), press);
            await other.undo();
            strict_1.default.equal(await press, 'succeeded');
        }
        finally {
            await (0, two_connections_js_1.endWriters)();
        }
    });
    await t.test('a return, or an edit of a line, beside Generate and beside Issue: each in its turn, none is ended', async () => {
        const start = '2027-12-14T09:00';
        await w.clock('2027-12-13T09:00');
        const cases = [];
        for (const door of ['generate', 'issue'])
            for (const writes of ['return', 'edit'])
                cases.push({
                    door,
                    writes,
                    o: await ordered([start, (0, proof_hire_price_js_1.later)(start, 60)]),
                });
        await w.clock(start);
        for (const { o } of cases)
            await o.units[0].out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 29));
        const table = await tableOf(cases[0].o.id);
        for (const { door, writes, o } of cases) {
            const unit = o.units[0];
            if (door === 'issue')
                await generate(o.id);
            const [invoice] = await invoicesOf(unit.line);
            const ended = [];
            // Stopped at the order, whoever holds its line by then.
            const third = await (0, two_connections_js_1.openWriter)(runtime, w.pool, context);
            try {
                await third.step((c) => (0, two_connections_js_1.holdRecord)(c, table, o.id, 'FOR UPDATE'));
                await request_context_js_1.deadlockRetryNotice.run((error) => ended.push(error), async () => {
                    const bills = door === 'issue'
                        ? w.issue(several_units_js_1.INVOICE, invoice, (0, proof_hire_price_js_1.later)(start, 29).slice(0, 10))
                        : generate(o.id);
                    await (0, two_connections_js_1.untilTheyWait)(w.pool, 1);
                    const writing = writes === 'return'
                        ? unit.back()
                        : w.edit(several_units_js_1.UNIT, unit.line, { amount: '10' });
                    await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
                    await third.undo();
                    strict_1.default.equal(await bills, 'succeeded', `${door} ${writes}`);
                    await writing;
                });
            }
            finally {
                await (0, two_connections_js_1.endWriters)();
            }
            strict_1.default.deepEqual(ended, [], `${door} beside ${writes}`);
            strict_1.default.deepEqual(await cents(unit.line), ['252000']);
        }
    });
    await t.test('an order whose figure takes too long is listed by name, and those behind it are billed', async () => {
        const start = '2028-02-01T09:00';
        await w.clock('2028-01-31T09:00');
        const orders = [
            await ordered([start, (0, proof_hire_price_js_1.later)(start, 60)]),
            await ordered([start, (0, proof_hire_price_js_1.later)(start, 60)]),
        ].sort((x, y) => (x.id < y.id ? -1 : 1));
        await w.clock(start);
        for (const o of orders)
            await o.units[0].out();
        const [slow, next] = orders;
        let listing = true;
        const p = await (0, prepared_bills_js_1.preparing)(w, (charges) => ({
            read: async (view, input) => {
                // Until its time is up, as a statement of the database would.
                if (listing && input.records.some((r) => r.recordId === slow.id))
                    for (;;) {
                        request_deadline_js_1.requestDeadline.getStore()();
                        await new Promise((done) => setTimeout(done, 50));
                    }
                return charges.read(view, input);
            },
        }));
        try {
            const { scheduleId } = await p.setUp(await p.owner(), several_units_js_1.ORDER);
            await w.clock((0, proof_hire_price_js_1.later)(start, 29));
            await p.list(scheduleId, '2028-03-01');
            listing = false;
            const { rows } = await w.pool.query('SELECT because FROM platform.daily_items WHERE schedule_id=$1 AND record_id=$2', [scheduleId, slow.id]);
            strict_1.default.match(rows[0].because, /takes too long to work out, 2028-03-01$/u);
            await p.drain();
            for (const o of [slow, next])
                strict_1.default.deepEqual(await cents(o.units[0].line), ['252000']);
        }
        finally {
            await p.close();
        }
    });
    await t.test('a deposit of the order stands on the same draft', async () => {
        await w.ship([several_units_js_1.deposit]);
        const start = '2028-05-01T09:00';
        await w.clock('2028-04-30T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 3)], [start, (0, proof_hire_price_js_1.later)(start, 5)]);
        await w.edit(several_units_js_1.ORDER, o.id, {
            from: (0, proof_world_js_1.when)(start),
            until: (0, proof_world_js_1.when)((0, proof_hire_price_js_1.later)(start, 5)),
        });
        await w.publish(several_units_js_1.ORDER, o.id, 'Deposit', { price: '200' });
        await w.clock(start);
        for (const unit of o.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 3));
        await o.units[0].back();
        await w.clock((0, proof_hire_price_js_1.later)(start, 5));
        await o.units[1].back();
        strict_1.default.equal(await generate(o.id), 'succeeded');
        const lines = [o.id, ...o.units.map((unit) => unit.line)];
        strict_1.default.deepEqual(await Promise.all(lines.map(cents)), [
            ['20000'],
            ['27000'],
            ['45000'],
        ]);
        strict_1.default.equal((await invoicesOf(...lines)).length, 1);
    });
    await runtime.end();
}
