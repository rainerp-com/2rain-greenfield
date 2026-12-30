"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-619 (estimate 300 s)
/**
 * BATCH-278: LOST-SAYS-1 with KIND-COUNT-1. A list of steps on two machines of
 * one kind takes both and the kind in one statement, by key. Beside a hand-over
 * of the second one, which takes that machine and the kind, nobody is ended by
 * the database: a list with followers and one without. Machines are a test case.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const record_follows_host_js_1 = require("../../packages/postgres-provider/src/record-follows-host.js");
const step_locks_js_1 = require("../../packages/postgres-provider/src/step-locks.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const says_locks_js_1 = require("../helpers/says-locks.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const two_connections_js_1 = require("../helpers/two-connections.js");
(0, node_test_1.default)('BATCH-278: a list on two machines of one kind beside a hand-over by the kind', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-278-list-diaries', batch_277_kind_steps_js_1.LOST_AND_MOVED, async (w) => {
    const start = (0, lost_unit_world_js_1.at)(-3);
    await w.clock(start);
    const y = await (0, kind_count_world_js_1.kindYard)(w, '', {
        since: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    });
    const keys = async () => new Map((await w.pool.query(`SELECT record_id::text AS id, resource_key::text AS key FROM platform.booking_resources`)).rows.map(({ id, key }) => [id, key]));
    // A machine that comes before its kind by key: the hand-over holds it
    // while it waits for the kind.
    const pumps = [...y.pumps];
    const lower = async () => {
        const at = await keys();
        return pumps.find((pump) => at.get(pump) < at.get(y.kind));
    };
    for (let k = 0; k < 40 && !(await lower()); k += 1) {
        const more = await y.pump(`More ${String(k)}`);
        strict_1.default.equal(await y.belongs('add', y.kind, more), 'succeeded');
        pumps.push(more);
    }
    const second = (await lower());
    const first = pumps.find((pump) => pump !== second);
    const birk = await y.lineOf('Birk', start, (0, lost_unit_world_js_1.at)(3));
    await birk.order.move('agree');
    await birk.unit.hold(second);
    await birk.unit.confirm();
    const context = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view)));
    const { host, port, database } = w.pool.options;
    const runtime = new pg_1.default.Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
        max: 2,
    });
    runtime.on('error', () => undefined);
    const scope = {
        tenantId: context.tenantId,
        environmentId: context.environmentId,
    };
    const storage = await (0, says_locks_js_1.storageOf)({
        w,
        scope: [scope.tenantId, scope.environmentId],
    });
    const both = () => Promise.resolve([first, second].map((recordId) => ({
        entityId: (0, proof_world_js_1.entity)(several_units_steps_js_1.PUMP),
        recordId,
    })));
    const none = () => Promise.resolve();
    const pressed = `northstar.app:operation.${several_units_steps_js_1.ORDER}_action_close`;
    /** The list starts first; both then wait for the kind's own row. */
    const crossing = async (kind, step) => {
        await w.clock(Date.now());
        const before = await (0, lost_of_several_js_1.deadlocks)(w);
        const holder = await w.pool.connect();
        try {
            await holder.query('BEGIN');
            const { rowCount } = await holder.query(`SELECT FROM platform.booking_resources WHERE record_id=$1 AND kind='class' FOR UPDATE`, [y.kind]);
            strict_1.default.equal(rowCount, 1);
            const writer = await (0, two_connections_js_1.openWriter)(runtime, w.pool, context);
            await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const list = writer.step((client) => kind === 'plain'
                    ? (0, step_locks_js_1.lockStepKeys)(client, storage, view, scope, agent_world_js_1.COMPANY, [], pressed, none, [], [], undefined, both)
                    : (0, record_follows_host_js_1.lockFollows)({ client, storage, view }, {
                        operationId: pressed,
                        company: agent_world_js_1.COMPANY,
                        records: [],
                        named: [],
                        entries: [],
                        steps: [],
                        customers: [],
                    }, none, undefined, [], undefined, [], both));
                const listed = (0, two_connections_js_1.endOf)(list);
                await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), list);
                const handed = (0, billing_drafts_world_js_1.outcome)(y.handOver(birk.unit.line, step));
                await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
                await holder.query('COMMIT');
                // One that was ended lets go too, or the other waits for ever.
                const done = await listed;
                await (done === 'done' ? writer.commit() : writer.undo());
                strict_1.default.deepEqual([done, await handed], ['done', 'succeeded']);
            });
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
            await (0, two_connections_js_1.endWriters)();
        }
        await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
        strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
    };
    try {
        await t.test('a list without followers', async () => {
            await crossing('plain', 'start');
            strict_1.default.equal((await y.live(birk.unit.line, several_units_steps_js_1.SLOT))?.state, 'inUse');
        });
        await t.test('a list with followers', async () => {
            // Handed over by now, also where the one above was ended.
            if ((await y.live(birk.unit.line, several_units_steps_js_1.SLOT))?.state !== 'inUse')
                strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(y.handOver(birk.unit.line, 'start')), 'succeeded');
            await crossing('followed', 'return');
            strict_1.default.equal(await y.live(birk.unit.line, several_units_steps_js_1.SLOT), undefined);
            strict_1.default.equal(await w.state(several_units_steps_js_1.UNIT, birk.unit.line), 'agreed');
        });
    }
    finally {
        await runtime.end();
    }
}));
