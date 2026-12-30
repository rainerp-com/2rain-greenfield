"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-386 (estimate 313 s)
/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6, §4):
 * the business decides when a role may be booked. The Visit -> Equipment role
 * is limited to Contract (Quote -> Order -> Contract, Reopen back to Quote) by
 * `limitBookingStates`. The booking writer (migration 0141) refuses a Hold or
 * Confirm outside Contract on every channel, after the receipt replay and the
 * owner revision check; Cancel is never limited; the record page offers Hold
 * only at Contract (T5) and a forged or stale Task gets the plain sentence.
 * Controls: test/evidence/BOOKING-SLOT-UI-3.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const booking_states_fixture_js_1 = require("../helpers/booking-states-fixture.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const HOLD = `${agent_world_js_1.NS}:operation.custom_visit_equipment_hold`;
const STATE_FIELD = `${agent_world_js_1.NS}:derived_state_field.machine.custom_visit`;
const world = (name) => (0, booking_slot_ui_world_js_1.visitWorld)(name, (0, booking_states_fixture_js_1.bookingStatesRelease)());
const move = async (w, recordId, verb) => w.invoke((0, booking_states_fixture_js_1.MOVE)(verb), {
    recordId,
    expectedRevision: (await w.read('custom_visit', recordId)).revision,
});
const stateOf = async (w, recordId) => (await w.read('custom_visit', recordId)).values[STATE_FIELD];
const liveCount = (admin, recordId) => admin
    .query(`SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`, [recordId])
    .then((r) => r.rows[0].n);
(0, node_test_1.test)('API hold of a Quote visit is booking.ownerStateNotAllowed; at Contract it holds', async () => {
    const { world: w, unit } = await world('booking-states-api');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const visit = await w.create('custom_visit', { name: 'Visit 1' });
        strict_1.default.equal(await stateOf(w, visit.recordId), (0, booking_states_fixture_js_1.STATE)('quote'));
        // The API (and the assistant) call the writer directly, past every button.
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.hold)(w, visit, u7.recordId, '09:00', '12:00'), { message: 'booking.ownerStateNotAllowed' }, 'a Quote visit was held');
        await move(w, visit.recordId, 'accept');
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', visit.recordId), u7.recordId, '09:00', '12:00'), { message: 'booking.ownerStateNotAllowed' });
        strict_1.default.equal(await liveCount(admin, visit.recordId), 0);
        await move(w, visit.recordId, 'sign');
        strict_1.default.equal(await stateOf(w, visit.recordId), (0, booking_states_fixture_js_1.STATE)('contract'));
        const held = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', visit.recordId), u7.recordId, '09:00', '12:00');
        strict_1.default.equal(held.state, 'hold');
        strict_1.default.equal(await liveCount(admin, visit.recordId), 1);
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('cancel of a confirmed booking succeeds outside the allowed states; confirm of a hold waits for Contract', async () => {
    const { world: w, unit } = await world('booking-states-cancel');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const u9 = await unit('U-9');
        const a = await w.create('custom_visit', { name: 'Visit A' });
        const b = await w.create('custom_visit', { name: 'Visit B' });
        for (const v of [a, b]) {
            await move(w, v.recordId, 'accept');
            await move(w, v.recordId, 'sign');
        }
        const heldA = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', a.recordId), u7.recordId, '09:00', '12:00');
        const heldB = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', b.recordId), u9.recordId, '09:00', '12:00');
        await (0, booking_slot_ui_world_js_1.verb)(w, 'confirm', a.recordId, heldA.bookingId, 1);
        // Both move back to Quote: the bookings are kept (design §3.6).
        await move(w, a.recordId, 'reopen');
        await move(w, b.recordId, 'reopen');
        strict_1.default.equal(await liveCount(admin, a.recordId), 1);
        strict_1.default.equal(await liveCount(admin, b.recordId), 1);
        // Confirm of B's hold is limited, Cancel of A's confirmed booking is not (C1).
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.verb)(w, 'confirm', b.recordId, heldB.bookingId, 1), {
            message: 'booking.ownerStateNotAllowed',
        });
        const cancelled = await (0, booking_slot_ui_world_js_1.verb)(w, 'cancel', a.recordId, heldA.bookingId, 2);
        strict_1.default.equal(cancelled.outcome, 'succeeded');
        strict_1.default.equal(await liveCount(admin, a.recordId), 0);
    }
    finally {
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('retry of a committed confirm after a transition returns the receipt', async () => {
    const { world: w, unit } = await world('booking-states-retry');
    try {
        const u7 = await unit('U-7');
        const v = await w.create('custom_visit', { name: 'Visit R' });
        await move(w, v.recordId, 'accept');
        await move(w, v.recordId, 'sign');
        const held = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', v.recordId), u7.recordId, '09:00', '12:00');
        const input = {
            recordId: v.recordId,
            expectedRevision: (await w.read('custom_visit', v.recordId)).revision,
            arguments: { bookingId: held.bookingId, bookingRevision: 1 },
        };
        const idempotencyKey = (0, node_crypto_1.randomUUID)();
        const first = await w.invoke('custom_visit_equipment_confirm', input, {
            idempotencyKey,
        });
        strict_1.default.equal(first.outcome, 'succeeded');
        await move(w, v.recordId, 'reopen');
        // S7: the receipt is returned before the state is read again.
        const again = await w.invoke('custom_visit_equipment_confirm', input, {
            idempotencyKey,
        });
        strict_1.default.equal(again.outcome, 'succeeded');
        strict_1.default.deepEqual(again.capabilityResult, first.capabilityResult);
    }
    finally {
        await w.close();
    }
});
(0, node_test_1.test)('transition between check and write answers staleOwnerRevision or waits', async () => {
    const { world: w, unit } = await world('booking-states-race');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    const blocker = await admin.connect();
    try {
        const u7 = await unit('U-7');
        const v = await w.create('custom_visit', { name: 'Visit C' });
        await move(w, v.recordId, 'accept');
        await move(w, v.recordId, 'sign');
        const contract = await w.read('custom_visit', v.recordId);
        // S2 rests on a transition moving the owner revision: pinned first.
        await move(w, v.recordId, 'reopen');
        const reopened = await w.read('custom_visit', v.recordId);
        strict_1.default.ok(reopened.revision > contract.revision);
        await move(w, v.recordId, 'accept');
        await move(w, v.recordId, 'sign');
        const signed = await w.read('custom_visit', v.recordId);
        // A transition holds the visit row while the hold is in flight: the
        // visit's own table and state column, found by the row's own values.
        let table = '';
        let column = '';
        for (const { t } of (await admin.query(`SELECT table_name AS t FROM information_schema.columns
          WHERE table_schema='north_star_module' AND column_name='record_id'`)).rows) {
            const row = (await admin.query(`SELECT to_jsonb(x) AS r FROM north_star_module."${t}" x WHERE record_id=$1`, [v.recordId])).rows[0]?.r;
            const key = row && Object.keys(row).find((k) => row[k] === (0, booking_states_fixture_js_1.STATE)('contract'));
            if (key)
                [table, column] = [t, key];
        }
        strict_1.default.ok(table && column, 'the visit row and its state column');
        await blocker.query('BEGIN');
        await blocker.query(`UPDATE north_star_module."${table}" SET "${column}"=$2, revision=revision+1 WHERE record_id=$1`, [v.recordId, (0, booking_states_fixture_js_1.STATE)('quote')]);
        const pending = (0, booking_slot_ui_world_js_1.hold)(w, signed, u7.recordId, '09:00', '12:00').then(() => 'held', (error) => error.message);
        await new Promise((done) => setTimeout(done, 500));
        await blocker.query('COMMIT');
        const outcome = await pending;
        strict_1.default.ok(['booking.staleOwnerRevision', 'booking.ownerStateNotAllowed'].includes(outcome), `a hold raced past a transition: ${outcome}`);
        strict_1.default.equal(await liveCount(admin, v.recordId), 0);
    }
    finally {
        await blocker.query('ROLLBACK').catch(() => undefined);
        blocker.release();
        await admin.end();
        await w.close();
    }
});
(0, node_test_1.test)('the record page offers Hold only at Contract; a stale or forged Task never books at Quote', async () => {
    const { world: w, unit } = await world('booking-states-page');
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const v = await w.create('custom_visit', { name: 'Visit P' });
        const driver = (0, booking_slot_ui_world_js_1.taskDriver)(w, v.recordId);
        const holdFields = {
            compositionAction: (0, booking_slot_ui_world_js_1.task)('hold'),
            [`${booking_slot_ui_world_js_1.WHEN}:start`]: `${booking_slot_ui_world_js_1.day}T09:00`,
            [`${booking_slot_ui_world_js_1.WHEN}:end`]: `${booking_slot_ui_world_js_1.day}T12:00`,
            [booking_slot_ui_world_js_1.WHICH]: u7.recordId,
        };
        // T5: Hold is not offered while the visit is a Quote, and a forged post
        // of the Task is not run.
        strict_1.default.ok(!(await driver.offered()).includes((0, booking_slot_ui_world_js_1.task)('hold')));
        strict_1.default.ok((await driver.offered()).includes((0, booking_slot_ui_world_js_1.task)('cancel')));
        const forged = await driver.post({ ...holdFields, taskStage: 'prepare' });
        strict_1.default.match(forged, /COMPOSITION_TASK_UNAVAILABLE/u);
        // The refusal sentence names the allowed states in the record's words.
        strict_1.default.equal(await (0, booking_slot_ui_world_js_1.run)(w, async (view) => (0, surface_composition_js_1.allowedStatesWords)(view, HOLD)), 'Contract');
        await move(w, v.recordId, 'accept');
        await move(w, v.recordId, 'sign');
        driver.reset();
        strict_1.default.ok((await driver.offered()).includes((0, booking_slot_ui_world_js_1.task)('hold')));
        // A page reviewed at Contract, confirmed after the visit was reopened.
        await driver.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('hold') });
        const review = await driver.post({ ...holdFields, taskStage: 'prepare' });
        await move(w, v.recordId, 'reopen');
        const stale = await driver.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('hold'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(review),
        });
        strict_1.default.match(stale, /This Visit was changed since you opened it\. Reload it and try again\./u, stale.slice(-1200));
        strict_1.default.equal(await liveCount(admin, v.recordId), 0);
        // Fix round 1: the writer's own refusal reaches the page as the plain
        // sentence. The visit is at Contract again when reviewed; its state then
        // leaves Contract without its revision moving (no Customize path does
        // this; it isolates the state check from the revision check), so the
        // writer, not the revision, refuses the confirmed hold.
        await move(w, v.recordId, 'accept');
        await move(w, v.recordId, 'sign');
        driver.reset();
        await driver.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('hold') });
        const again = await driver.post({ ...holdFields, taskStage: 'prepare' });
        const { table, row } = await moduleRow(admin, v.recordId);
        const column = Object.keys(row).find((k) => row[k] === (0, booking_states_fixture_js_1.STATE)('contract'));
        await admin.query(`UPDATE north_star_module."${table}" SET "${column}"=$2 WHERE record_id=$1`, [v.recordId, (0, booking_states_fixture_js_1.STATE)('order')]);
        const refused = await driver.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('hold'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(again),
        });
        strict_1.default.match(refused, /Equipment can be booked only while this Visit is Contract\./u, refused.slice(-1200));
        strict_1.default.equal(await liveCount(admin, v.recordId), 0);
    }
    finally {
        await admin.end();
        await w.close();
    }
});
/** The module table and row of a record, found by its own record ID. */
async function moduleRow(admin, recordId) {
    for (const { t } of (await admin.query(`SELECT table_name AS t FROM information_schema.columns
        WHERE table_schema='north_star_module' AND column_name='record_id'`)).rows) {
        const row = (await admin.query(`SELECT to_jsonb(x) AS r FROM north_star_module."${t}" x WHERE record_id=$1`, [recordId])).rows[0]?.r;
        if (row)
            return { table: t, row };
    }
    throw new Error('no module row for ' + recordId);
}
(0, node_test_1.test)('class and pool Holds on a Quote visit are booking.ownerStateNotAllowed; at Contract they hold', async () => {
    // Fix round 1: the owner rule (books only at contract, never at quote)
    // holds for every kind of role, not only a named unit.
    const { world: w, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-states-kinds', (0, booking_states_fixture_js_1.bookingStatesKindsRelease)());
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const local = (operationId) => operationId.split(':operation.')[1];
        const catalog = await (0, booking_slot_ui_world_js_1.run)(w, async (view) => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload));
        const find = (version, kind, operation) => catalog.find((o) => {
            const b = o.booking;
            return (b?.bindingVersion === version &&
                b.kind === kind &&
                b.operation === operation &&
                (operation === 'addMember' ||
                    b.ownerEntity === `${agent_world_js_1.NS}:entity.custom_visit`));
        }).operationId;
        const classHold = local(find('booking.commitment/v1', 'class', 'hold'));
        const enroll = local(find('booking.class/v1', 'class', 'addMember'));
        // An Equipment type with one enrolled unit; a unit kept as a pool.
        const type = await w.create('custom_equipment_type', { name: 'Diggers' });
        const member = await unit('U-1');
        const enrolled = await w.invoke(enroll, {
            recordId: type.recordId,
            expectedRevision: type.revision,
            arguments: {
                resourceId: member.recordId,
                membershipRevision: 0,
                reason: 'Enroll',
            },
        });
        strict_1.default.equal(enrolled.outcome, 'succeeded', JSON.stringify(enrolled));
        const pool = await unit('P-1');
        const visit = await w.create('custom_visit', { name: 'Visit K' });
        const holdOf = async (operation, resourceId) => w
            .invoke(operation, {
            recordId: visit.recordId,
            expectedRevision: (await w.read('custom_visit', visit.recordId))
                .revision,
            arguments: {
                resourceId,
                quantity: '1',
                interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '12:00'),
            },
        })
            .then((r) => r.capabilityResult.state);
        // At Quote (and at Order) neither kind is held.
        for (const step of ['quote', 'accept']) {
            if (step === 'accept')
                await move(w, visit.recordId, 'accept');
            await strict_1.default.rejects(holdOf(classHold, type.recordId), {
                message: 'booking.ownerStateNotAllowed',
            });
            await strict_1.default.rejects(holdOf((0, booking_states_fixture_js_1.POOL)('hold'), pool.recordId), {
                message: 'booking.ownerStateNotAllowed',
            });
        }
        strict_1.default.equal(await liveCount(admin, visit.recordId), 0);
        await move(w, visit.recordId, 'sign');
        // The pool's capacity, set as its steward would (no pool command is
        // declared through Customize yet); it cites the enrolment's receipt.
        const { row } = await moduleRow(admin, pool.recordId);
        await admin.query(`WITH d AS (INSERT INTO platform.booking_resources
           (tenant_id,environment_id,entity_id,company_id,record_id,kind,unit,quantity_scale)
         VALUES ($1,$2,$3,$4,$5,'pool','each',0) RETURNING *)
       INSERT INTO platform.booking_pool_capacity
         (tenant_id,environment_id,resource_key,revision,valid_from,quantity,receipt_id)
       SELECT d.tenant_id,d.environment_id,d.resource_key,1,'2000-01-01',2,
         (SELECT receipt_id FROM platform.booking_receipts r
           WHERE (r.tenant_id,r.environment_id)=(d.tenant_id,d.environment_id) LIMIT 1)
         FROM d`, [
            row.tenant_id,
            row.environment_id,
            `${agent_world_js_1.NS}:entity.custom_equipment`,
            row.legal_entity_id ?? null,
            pool.recordId,
        ]);
        strict_1.default.equal(await holdOf(classHold, type.recordId), 'hold');
        strict_1.default.equal(await holdOf((0, booking_states_fixture_js_1.POOL)('hold'), pool.recordId), 'hold');
        strict_1.default.equal(await liveCount(admin, visit.recordId), 2);
    }
    finally {
        await admin.end();
        await w.close();
    }
});
