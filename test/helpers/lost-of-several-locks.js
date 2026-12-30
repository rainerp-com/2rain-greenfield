"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCK_CASES = exports.locksWorld = void 0;
exports.locksOf = locksOf;
exports.locksWorldOf = locksWorldOf;
/**
 * LOST-UNIT-2, step 3: the one order of locks where units of one order are
 * reported lost and taken back beside each other. Another connection holds the
 * one lock a press must wait for, so it is seen to wait by the database, and
 * what it holds while it waits is asked of the database too: no race.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const issue_locks_js_1 = require("../../packages/postgres-provider/src/issue-locks.js");
const docgen_open_drafts_js_1 = require("../../packages/postgres-provider/src/docgen-open-drafts.js");
const stock_serializer_js_1 = require("../../packages/postgres-provider/src/stock-serializer.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const lost_of_several_js_1 = require("./lost-of-several.js");
const lost_of_several_steps_js_1 = require("./lost-of-several-steps.js");
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_js_1 = require("./several-units.js");
const two_connections_js_1 = require("./two-connections.js");
/** The company of these proofs, and the connections that hold a lock. */
async function locksOf(w, stocked) {
    const context = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view)));
    const { host, port, database } = w.pool.options;
    const runtime = new pg_1.default.Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
        max: 4,
    });
    runtime.on('error', () => undefined);
    const s = await (0, lost_of_several_js_1.lostOfSeveral)(w, '', stocked);
    const day = (days) => (0, lost_unit_world_js_1.at)(days).slice(0, 10);
    const scope = [context.tenantId, context.environmentId];
    const key = (writer, text) => writer.step((c) => c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [text]));
    /** Whether nobody holds the order's row or the line's now. */
    const rowsAreFree = async (order, line) => {
        for (const id of [order, line]) {
            const { rows } = await w.pool.query(`SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND column_name='record_id'`);
            for (const { name } of rows)
                await w.pool.query(`SELECT FROM north_star_module."${name}" WHERE record_id=$1 FOR UPDATE NOWAIT`, [id]);
        }
    };
    const writer = () => (0, two_connections_js_1.openWriter)(runtime, w.pool, context);
    return {
        s,
        w,
        day,
        scope,
        key,
        rowsAreFree,
        writer,
        end: async () => {
            await (0, two_connections_js_1.endWriters)();
            await runtime.end();
        },
    };
}
const CASES = [
    {
        name: 'an undo waits for the stock and for the customer before it holds a row of the order',
        run: async ({ s, w, day, scope, key, rowsAreFree, writer }) => {
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
            const [a] = o.units;
            await w.clock(Date.now());
            await s.report(a.line, day(-4));
            const undone = await s.review(lost_of_several_steps_js_1.UNDO, a.line);
            strict_1.default.ok(undone.grant, s.said(undone));
            const holder = await writer();
            await holder.step((c) => (0, stock_serializer_js_1.acquireStockIdentityLocks)(c, [s.depot, s.outAt].map((locationId) => ({
                tenantId: scope[0],
                environmentId: scope[1],
                legalEntityId: agent_world_js_1.COMPANY,
                itemId: s.item,
                locationId,
            }))));
            const next = await writer();
            await key(next, (0, issue_locks_js_1.counterpartyLockText)({ tenantId: scope[0], environmentId: scope[1] }, agent_world_js_1.COMPANY, s.customer));
            const undo = s.confirm(lost_of_several_steps_js_1.UNDO, undone);
            undo.catch(() => undefined);
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), undo);
            await rowsAreFree(o.id, a.line);
            await holder.commit();
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), undo);
            await rowsAreFree(o.id, a.line);
            await next.commit();
            strict_1.default.equal((await undo).outcome, 'succeeded');
            strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'agreed');
        },
    },
    {
        name: 'one unit is taken back while another of the same order is reported lost: nobody is ended, each is done once',
        run: async ({ s, w, day, scope, key, writer }) => {
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
            const [a, b] = o.units;
            await w.clock(Date.now());
            await s.report(a.line, day(-4));
            const undone = await s.review(lost_of_several_steps_js_1.UNDO, a.line);
            const reported = await s.review(lost_of_several_steps_js_1.REPORT, b.line, s.lostOn(day(-3)));
            strict_1.default.ok(undone.grant, s.said(undone));
            strict_1.default.ok(reported.grant, s.said(reported));
            const before = await (0, lost_of_several_js_1.deadlocks)(w);
            // The report has the stock and waits for its bill; the undo comes then.
            const holder = await writer();
            await key(holder, (0, docgen_open_drafts_js_1.recordDraftKey)(scope, agent_world_js_1.COMPANY, (0, proof_world_js_1.entity)(several_units_js_1.ORDER), (0, proof_world_js_1.entity)(several_units_js_1.INVOICE), o.id));
            const report = s.confirm(lost_of_several_steps_js_1.REPORT, reported);
            report.catch(() => undefined);
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), report);
            const undo = s.confirm(lost_of_several_steps_js_1.UNDO, undone);
            undo.catch(() => undefined);
            await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
            await holder.commit();
            strict_1.default.equal((await report).outcome, 'succeeded');
            // What it read changed by then, or it did not: done once, either way.
            await undo.catch(() => s.undo(a.line));
            strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
            strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'agreed');
            strict_1.default.equal(await w.state(several_units_js_1.UNIT, b.line), 'lost');
            strict_1.default.equal(await s.losses(o.id), 1);
            strict_1.default.deepEqual(await s.cents(b.line), ['27000']);
            strict_1.default.deepEqual(await s.cents(a.line), []);
        },
    },
    {
        name: 'a report waits for the charges of the order before it holds a row of it',
        run: async ({ s, w, day, rowsAreFree, writer }) => {
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
            const [a] = o.units;
            await w.clock(Date.now());
            const holder = await writer();
            await holder.step((c) => c.query('SELECT FROM platform.billing_coverage_lock($1,$2,$3,$4)', [
                agent_world_js_1.COMPANY,
                (0, proof_world_js_1.entity)(several_units_js_1.UNIT),
                a.line,
                several_units_js_1.RULE,
            ]));
            const review = s.review(lost_of_several_steps_js_1.REPORT, a.line, s.lostOn(day(-3)));
            review.catch(() => undefined);
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), review);
            await rowsAreFree(o.id, a.line);
            await holder.commit();
            const reviewed = await review;
            strict_1.default.ok(reviewed.grant, s.said(reviewed));
        },
    },
];
/** One world for all of them, opened by the first and closed after the last. */
/** One world for a file: opened by its first case, closed after its last. */
function locksWorldOf(name, steps, stocked) {
    let opened;
    let finish = () => undefined;
    let whole;
    return {
        open: () => (opened ??= new Promise((resolve, reject) => {
            whole = (0, proof_world_js_1.withProofWorld)(name, steps, (w) => locksOf(w, stocked).then(async (locks) => {
                resolve(locks);
                await new Promise((done) => (finish = done));
                await locks.end();
            }));
            whole.catch(reject);
        })),
        close: async () => {
            finish();
            await whole;
        },
    };
}
exports.locksWorld = locksWorldOf('lost-of-several-locks', lost_of_several_steps_js_1.LOST_OF_SEVERAL);
exports.LOCK_CASES = CASES.map(({ name, run }) => ({
    name,
    run: async (locks) => {
        try {
            await run(locks);
        }
        finally {
            await (0, two_connections_js_1.endWriters)();
        }
    },
}));
