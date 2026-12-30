"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-532 (estimate 225 s)
/**
 * CANCEL-EFFECTS-1, effect 1 on PostgreSQL: a move the owner marked as
 * cancelling the record (Drop, Contract -> Dropped) is refused while the
 * visit still has an open booking, by the single state writer's check under
 * the record's row lock (record-state-move.ts, migration 0205, one rule with
 * RESOURCE-ALLOCATION-1's release). The refusal names the booking's role and
 * state to a person who may see the visit's bookings, and only that an open
 * booking blocks the move to anyone else (review ruling 7); nothing is half
 * applied: the visit stays at Contract and the booking keeps its capacity.
 * Once the person has cancelled the booking, Drop goes ahead. An ordinary move
 * (Reopen) is never checked and leaves a booking as it is. A dropped visit
 * (Dropped is reached only by Drop) is never booked again, although the role
 * has no state limit: the booking executor refuses Hold there and the page
 * does not offer it (review ruling 6).
 *
 * Controls (test/evidence/CANCEL-EFFECTS-1.expected-red.json): a cancelled
 * record whose booking still holds capacity; a cancellation half applied; an
 * unmarked move that cancels something.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const cancel_effects_fixture_js_1 = require("../helpers/cancel-effects-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const STATE_FIELD = 'northstar.app:derived_state_field.machine.custom_visit';
const move = async (w, recordId, name) => {
    try {
        await w.invoke((0, cancel_effects_fixture_js_1.CANCEL_MOVE)(name), {
            recordId,
            expectedRevision: (await w.read('custom_visit', recordId)).revision,
        });
        return 'succeeded';
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
};
const stateOf = async (w, recordId) => (await w.read('custom_visit', recordId)).values[STATE_FIELD];
const live = (admin, recordId) => admin
    .query(`SELECT c.state FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')
        ORDER BY c.state`, [recordId])
    .then((r) => r.rows.map((row) => row.state));
(0, node_test_1.test)('CANCEL-EFFECTS-1: a cancelling move is refused while the record has an open booking; an ordinary move is not', async (t) => {
    const { world: w, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('cancel-effects', (0, cancel_effects_fixture_js_1.cancellingBookingRelease)());
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const u9 = await unit('U-9');
        const signed = async (name) => {
            const v = await w.create('custom_visit', { name });
            strict_1.default.equal(await move(w, v.recordId, 'accept'), 'succeeded');
            strict_1.default.equal(await move(w, v.recordId, 'sign'), 'succeeded');
            return v.recordId;
        };
        await t.test('Drop with a held booking is refused by name and changes nothing; after Cancel it goes ahead', async () => {
            const a = await signed('Visit A');
            const held = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', a), u7.recordId, '09:00', '12:00');
            strict_1.default.equal(held.state, 'hold');
            const revision = (await w.read('custom_visit', a)).revision;
            strict_1.default.equal(await move(w, a, 'drop'), 'MODULE_MOVE_BOOKINGS_OPEN: Drop cannot go ahead while this record has an open booking: Equipment (held). Cancel or return the booking first, then Drop again. Nothing was changed.');
            // Nothing half applied: the visit, its revision and the booking.
            strict_1.default.equal(await stateOf(w, a), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract'));
            strict_1.default.equal((await w.read('custom_visit', a)).revision, revision);
            strict_1.default.deepEqual(await live(admin, a), ['hold']);
            // The capacity is still the visit's: another visit cannot take U-7.
            const b = await signed('Visit B');
            await strict_1.default.rejects((0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', b), u7.recordId, '10:00', '11:00'));
            // The person cancels the booking; Drop then goes ahead.
            await (0, booking_slot_ui_world_js_1.verb)(w, 'cancel', a, held.bookingId, held.revision);
            strict_1.default.deepEqual(await live(admin, a), []);
            strict_1.default.equal(await move(w, a, 'drop'), 'succeeded');
            strict_1.default.equal(await stateOf(w, a), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped'));
        });
        await t.test('a confirmed booking is named too; Reopen (unmarked) keeps it as it is', async () => {
            const c = await signed('Visit C');
            const held = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', c), u9.recordId, '13:00', '15:00');
            await (0, booking_slot_ui_world_js_1.verb)(w, 'confirm', c, held.bookingId, held.revision);
            strict_1.default.deepEqual(await live(admin, c), ['confirmed']);
            strict_1.default.equal(await move(w, c, 'drop'), 'MODULE_MOVE_BOOKINGS_OPEN: Drop cannot go ahead while this record has an open booking: Equipment (confirmed). Cancel or return the booking first, then Drop again. Nothing was changed.');
            strict_1.default.equal(await stateOf(w, c), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract'));
            // An ordinary move: no check, and the booking is untouched.
            strict_1.default.equal(await move(w, c, 'reopen'), 'succeeded');
            strict_1.default.equal(await stateOf(w, c), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('quote'));
            strict_1.default.deepEqual(await live(admin, c), ['confirmed']);
        });
        await t.test('Drop of a visit with no booking goes ahead; the dropped visit is never booked again and the page offers no Hold', async () => {
            const d = await signed('Visit D');
            strict_1.default.equal(await move(w, d, 'drop'), 'succeeded');
            strict_1.default.equal(await stateOf(w, d), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped'));
            // Ruling 6: no state limit on Equipment, still no booking on Dropped.
            await strict_1.default.rejects((0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', d), u9.recordId, '16:00', '17:00'), (error) => {
                strict_1.default.equal(error.message, 'booking.ownerCancelled');
                return true;
            });
            strict_1.default.deepEqual(await live(admin, d), []);
            const offered = await (0, booking_slot_ui_world_js_1.taskDriver)(w, d).offered();
            strict_1.default.ok(!offered.includes((0, booking_slot_ui_world_js_1.task)('hold')), JSON.stringify(offered));
            // At Contract the same page offers Hold.
            const e = await signed('Visit E');
            strict_1.default.ok((await (0, booking_slot_ui_world_js_1.taskDriver)(w, e).offered()).includes((0, booking_slot_ui_world_js_1.task)('hold')));
        });
        await t.test("ruling 7: a person who may not see the visit's bookings learns only that an open booking blocks Drop", async () => {
            const f = await signed('Visit F');
            await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', f), u9.recordId, '18:00', '19:00');
            // The manager loses "See Visit bookings" (and keeps Drop).
            const revoked = await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
            WHERE permission_id = $1 AND revoked_at IS NULL`, [booking_slot_ui_world_js_1.BOOKINGS_PERMISSION]);
            strict_1.default.ok((revoked.rowCount ?? 0) > 0, 'a grant was revoked');
            strict_1.default.equal(await move(w, f, 'drop'), "MODULE_MOVE_BOOKINGS_OPEN: Drop cannot go ahead while this record has an open booking. Cancel or return the booking first, or ask someone who can see the record's bookings to do it, then Drop again. Nothing was changed.");
            strict_1.default.equal(await stateOf(w, f), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract'));
        });
        await t.test('ruling 4: the decision door re-reads no edge for a cancelling move, or for a move out of a released role’s states', async () => {
            // The released package; `released` limits Equipment's Hold to that
            // state and makes leaving it wait for the booking.
            const edge = async (verb, released) => Number((await admin.query(`SELECT count(*) AS n FROM platform.active_release_pointers p,
                        platform.contact_decision_edge(
                          jsonb_set(platform.document_app(p.tenant_id, p.environment_id), '{operations}',
                            (SELECT jsonb_agg(CASE WHEN $3::text IS NOT NULL AND o #>> '{booking,operation}' = 'hold'
                                THEN jsonb_set(jsonb_set(o, '{booking,releaseOutsideStates}', 'true'), '{precondition}',
                                       jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('value', jsonb_build_object('value', $3::text)))))
                                ELSE o END ORDER BY i)
                               FROM jsonb_array_elements(platform.document_app(p.tenant_id, p.environment_id)->'operations')
                                    WITH ORDINALITY x(o, i))),
                          $1, $2)`, [
                'northstar.app:entity.custom_visit',
                `northstar.app:operation.${(0, cancel_effects_fixture_js_1.CANCEL_MOVE)(verb)}`,
                released ? (0, cancel_effects_fixture_js_1.CANCEL_STATE)(released) : null,
            ])).rows[0]?.n);
            strict_1.default.equal(await edge('drop'), 0, 'the decision door would cancel a record whose bookings it never checks');
            strict_1.default.equal(await edge('reopen', 'contract'), 0, 'the decision door would leave the states a released role is held in');
            // Reopen ends in Quote: an ordinary move, or one inside the limit.
            strict_1.default.equal(await edge('reopen'), 1);
            strict_1.default.equal(await edge('reopen', 'quote'), 1);
        });
    }
    finally {
        await admin.end();
        await w.close();
    }
});
