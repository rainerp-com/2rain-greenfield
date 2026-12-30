"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-389 (estimate 312 s)
/**
 * CI-SPEED-1: part 2 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const resource_allocation_suite_js_1 = require("../helpers/resource-allocation-suite.js");
(0, node_test_1.test)('every writer of the work order state, and archive, is refused while the technician is live; once given back each goes through', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-writers');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const { order, booking } = await (0, resource_allocation_suite_js_1.confirmedOrder)(w);
        const view = await (0, resource_allocation_suite_js_1.viewOf)(w);
        const cancel = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((o) => o.operationId === (0, resource_allocation_suite_js_1.id)('operation.custom_work_order_action_cancel'));
        strict_1.default.equal(cancel.effect.kind, 'transitionStateEffect');
        const move = {
            entityId: (0, resource_allocation_suite_js_1.entity)('work_order'),
            stateFieldId: resource_allocation_suite_js_1.STATE_FIELD,
            fromStateId: resource_allocation_suite_js_1.OPEN,
            toStateId: resource_allocation_suite_js_1.CANCELLED,
            recordId: order.recordId,
            legalEntityId: agent_world_js_1.COMPANY,
        };
        const writers = [
            ['a person moving it (module-runtime-interpreter.ts)', cancel],
            ...resource_allocation_suite_js_1.WRITERS.map((name, i) => [
                name,
                {
                    ...cancel,
                    operationId: (0, resource_allocation_suite_js_1.id)(`operation.release_probe_${i}`),
                    effect: {
                        kind: 'registeredCapabilityEffect',
                        capability: { targetId: `northstar.probe:capability.${i}` },
                        moves: [move],
                    },
                },
            ]),
        ];
        const { rows } = await admin.query(`SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.booking_owner_cursors WHERE record_id=$1`, [order.recordId]);
        // Loaded after the runtime (its module and the interpreter import each other).
        const { assertRecordStateMove } = await import('../../packages/postgres-provider/src/record-state-move.js');
        const asWriter = async (writer) => {
            const client = await admin.connect();
            try {
                await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`, [rows[0].t, rows[0].e]);
                await assertRecordStateMove(client, view, writer, move);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        for (const [name, writer] of writers)
            await strict_1.default.rejects(asWriter(writer), resource_allocation_suite_js_1.refusedRelease, `${name} moved a work order out of Open while its technician was live`);
        // Archive, through the runtime: refused by the archive writer's own check
        // (require_record_archivable, 0088: any live booking), nothing changed.
        const archive = await (0, resource_allocation_suite_js_1.settle)(w.invoke('custom_work_order_archive', {
            recordId: order.recordId,
            expectedRevision: (await w.read('custom_work_order', order.recordId))
                .revision,
        }));
        // HIRE-RIGHT-1 (claim 6): in words, with the way out.
        const refused = (archive.ok ? {} : archive.error);
        strict_1.default.deepEqual([refused.code, refused.message], [
            'MODULE_ARCHIVE_BOOKED',
            'This record still has a booking. Cancel the booking first, then archive the record. Nothing was changed.',
        ], 'a work order was archived while keeping its technician');
        strict_1.default.equal(await (0, resource_allocation_suite_js_1.live)(admin, order.recordId), 1);
        strict_1.default.equal((await w.read('custom_work_order', order.recordId)).values[resource_allocation_suite_js_1.STATE_FIELD], resource_allocation_suite_js_1.OPEN);
        // Given back: every writer's check passes, and archive goes through.
        strict_1.default.equal((await (0, resource_allocation_suite_js_1.commandIn)(w, 'work_order', 'technician', 'cancel', order.recordId, booking)).outcome, 'succeeded');
        for (const [, writer] of writers)
            await asWriter(writer);
        const archived = await w.invoke('custom_work_order_archive', {
            recordId: order.recordId,
            expectedRevision: (await w.read('custom_work_order', order.recordId))
                .revision,
        });
        strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('a Hold and a Cancel racing on the same work order: in either order the work order never ends Cancelled with a live technician', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-race');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const tech = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        for (const first of ['hold', 'cancel']) {
            const order = await w.create('custom_work_order', {
                name: `Race ${first}`,
                skill: 'Electrical',
            });
            const table = await (0, resource_allocation_suite_js_1.ownerTable)(admin, order.recordId);
            const revision = (await w.read('custom_work_order', order.recordId))
                .revision;
            const hold = () => w.invoke('custom_work_order_technician_hold', {
                recordId: order.recordId,
                expectedRevision: revision,
                arguments: {
                    resourceId: tech.recordId,
                    quantity: '1',
                    interval: (0, resource_allocation_suite_js_1.interval)(first === 'hold' ? '09:00' : '13:00', first === 'hold' ? '10:00' : '14:00'),
                },
            });
            const cancel = () => w.invoke('custom_work_order_action_cancel', {
                recordId: order.recordId,
                expectedRevision: revision,
            });
            // A third session holds the work order's row; both requests queue behind
            // it in a known order, and run as soon as it lets go.
            const gate = await admin.connect();
            try {
                await gate.query('BEGIN');
                await gate.query(`SELECT 1 FROM north_star_module.${JSON.stringify(table)} WHERE record_id=$1 FOR UPDATE`, [order.recordId]);
                const a = (0, resource_allocation_suite_js_1.settle)(first === 'hold' ? hold() : cancel());
                await (0, resource_allocation_suite_js_1.waiters)(admin, w.databaseName, 1);
                const b = (0, resource_allocation_suite_js_1.settle)(first === 'hold' ? cancel() : hold());
                await (0, resource_allocation_suite_js_1.waiters)(admin, w.databaseName, 2);
                await gate.query('COMMIT');
                const [x, y] = await Promise.all([a, b]);
                const [held, moved] = first === 'hold' ? [x, y] : [y, x];
                const ok = (r) => r.ok && r.value.outcome === 'succeeded';
                const state = (await w.read('custom_work_order', order.recordId))
                    .values[resource_allocation_suite_js_1.STATE_FIELD];
                const n = await (0, resource_allocation_suite_js_1.live)(admin, order.recordId);
                strict_1.default.ok(!(state === resource_allocation_suite_js_1.CANCELLED && n > 0), `${first} first: the work order is Cancelled with ${n} live technician booking(s)`);
                // Whoever took the row first wins; the other is refused.
                if (first === 'hold') {
                    strict_1.default.ok(ok(held), `hold first: ${JSON.stringify(held).slice(0, 400)}`);
                    strict_1.default.ok(!ok(moved), 'hold first: the cancel went through');
                    // Refused by the release check itself (the Hold leaves the work
                    // order's revision alone), not by a stale revision.
                    strict_1.default.equal(moved.ok
                        ? null
                        : moved.error.details
                            ?.reason, 'bookingReleaseRequired');
                    strict_1.default.deepEqual([state, n], [resource_allocation_suite_js_1.OPEN, 1]);
                }
                else {
                    strict_1.default.ok(ok(moved), `cancel first: ${JSON.stringify(moved).slice(0, 400)}`);
                    strict_1.default.ok(!ok(held), 'cancel first: the hold went through');
                    strict_1.default.deepEqual([state, n], [resource_allocation_suite_js_1.CANCELLED, 0]);
                }
            }
            finally {
                await gate.query('ROLLBACK').catch(() => undefined);
                gate.release();
            }
        }
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('a Cancel running under REPEATABLE READ while a Hold commits ahead of it is refused, never answered from a stale snapshot', async (t) => {
    // Only the Cancel's transaction opens at REPEATABLE READ (the runtime opens
    // plain BEGIN, READ COMMITTED by default); its snapshot predates the Hold.
    const query = pg_1.default.Client.prototype.query;
    let repeatable = false;
    t.mock.method(pg_1.default.Client.prototype, 'query', function (...args) {
        if (repeatable && args[0] === 'BEGIN')
            args[0] = 'BEGIN ISOLATION LEVEL REPEATABLE READ';
        return Reflect.apply(query, this, args);
    });
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-isolation');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const tech = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        const order = await w.create('custom_work_order', {
            name: 'Stale',
            skill: 'Electrical',
        });
        const table = await (0, resource_allocation_suite_js_1.ownerTable)(admin, order.recordId);
        const revision = (await w.read('custom_work_order', order.recordId))
            .revision;
        const gate = await admin.connect();
        try {
            await gate.query('BEGIN');
            await gate.query(`SELECT 1 FROM north_star_module.${JSON.stringify(table)} WHERE record_id=$1 FOR UPDATE`, [order.recordId]);
            const held = (0, resource_allocation_suite_js_1.settle)(w.invoke('custom_work_order_technician_hold', {
                recordId: order.recordId,
                expectedRevision: revision,
                arguments: {
                    resourceId: tech.recordId,
                    quantity: '1',
                    interval: (0, resource_allocation_suite_js_1.interval)('09:00', '10:00'),
                },
            }));
            await (0, resource_allocation_suite_js_1.waiters)(admin, w.databaseName, 1);
            repeatable = true;
            const moved = (0, resource_allocation_suite_js_1.settle)(w.invoke('custom_work_order_action_cancel', {
                recordId: order.recordId,
                expectedRevision: revision,
            }));
            await (0, resource_allocation_suite_js_1.waiters)(admin, w.databaseName, 2);
            repeatable = false;
            await gate.query('COMMIT');
            const [h, m] = await Promise.all([held, moved]);
            strict_1.default.ok(h.ok && h.value.outcome === 'succeeded', JSON.stringify(h).slice(0, 400));
            const state = (await w.read('custom_work_order', order.recordId)).values[resource_allocation_suite_js_1.STATE_FIELD];
            const n = await (0, resource_allocation_suite_js_1.live)(admin, order.recordId);
            strict_1.default.ok(!(state === resource_allocation_suite_js_1.CANCELLED && n > 0), `a stale snapshot let the work order be cancelled with ${n} live technician booking(s)`);
            strict_1.default.deepEqual([state, n], [resource_allocation_suite_js_1.OPEN, 1]);
            // booking.releaseNeedsReadCommitted (a database refusal, P0001).
            strict_1.default.equal(m.ok
                ? null
                : m.error
                    .providerMetadata?.sqlstate, 'P0001');
        }
        finally {
            repeatable = false;
            await gate.query('ROLLBACK').catch(() => undefined);
            gate.release();
        }
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('a technician is allocated only inside working hours on working days, and never on a day off', async () => {
    const w = await (0, resource_allocation_suite_js_1.fresh)('allocation-calendar');
    try {
        const sam = await w.create('custom_technician', {
            name: 'Sam',
            skill: 'Electrical',
        });
        const kim = await w.create('custom_technician', {
            name: 'Kim',
            skill: 'Electrical',
        });
        const order = () => w.create('custom_work_order', { name: 'Job', skill: 'Electrical' });
        const hold = 'custom_work_order_technician_hold';
        const on = 'work_order';
        // 07:00 is before working hours; Saturday is not a working day.
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await order()).recordId, sam.recordId, resource_allocation_suite_js_1.day, '07:00', '09:00'), { message: 'booking.outsideWorkingCalendar' }, 'a technician was allocated outside the working calendar');
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await order()).recordId, sam.recordId, '2031-05-10', '09:00', '10:00'), { message: 'booking.outsideWorkingCalendar' }, 'a technician was allocated on a day that is not a working day');
        // A day off, kept as an owner-built record linking the technician.
        await w.create('custom_time_off', { name: 'Leave', from: resource_allocation_suite_js_1.day, to: resource_allocation_suite_js_1.day }, { technician: sam.recordId });
        await strict_1.default.rejects((0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await order()).recordId, sam.recordId, resource_allocation_suite_js_1.day, '09:00', '10:00'), { message: 'booking.resourceTimeOff' }, 'a technician was allocated on a day off');
        // Inside the calendar, on another technician (no day off), it is held.
        const held = await (0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await order()).recordId, kim.recordId, resource_allocation_suite_js_1.day, '08:00', '17:00');
        strict_1.default.equal(held.state, 'hold');
        // The next working day, Sam works again.
        const next = await (0, resource_allocation_suite_js_1.holdOn)(w, on, hold, (await order()).recordId, sam.recordId, '2031-05-07', '09:00', '10:00');
        strict_1.default.equal(next.state, 'hold');
    }
    finally {
        await w.close();
    }
});
