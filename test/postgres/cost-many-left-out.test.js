"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-531 (estimate 255 s)
/**
 * COST-MANY-1, review round 1: what a unit's linked figures leave out.
 *
 * Lets and Fixes collect cost beside Units. A let books a unit and may name it
 * in a link that can stay empty; a fix names only a let; a check names a unit
 * and does not collect cost; a unit may be part of another unit; a trip only
 * books one. Neither claims nor damages collect cost, and both are billed: a
 * claim names a let, a damage names one only on its lines. A note names a let
 * and is not billed, so it holds no figure and is not named.
 *
 * - Each type that is left out is named with its reason.
 * - A booking of the unit by a let that does not link to it is counted while
 *   it is live, also when the let names another unit; an ended one no longer
 *   says what it booked, so the answer is then not certain, never "none".
 * - Somebody who may not read bookings is told no number, and no denied read
 *   is written.
 * - 50 linked records are added up; 51 give no figure at all.
 *
 * Every name is an example; no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const record_invoiced_js_1 = require("../../apps/web/src/record-invoiced.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const cost_many_world_js_1 = require("../helpers/cost-many-world.js");
const release = () => (0, cost_many_world_js_1.letsRelease)({
    types: ['Fixes', 'Checks', 'Trips', 'Notes'],
    billed: ['Claims', 'Damages'],
    links: [
        ['fixes', 'Let', 'lets'],
        ['checks', 'Unit', 'units'],
        ['units', 'Part of', 'units'],
        ['claims', 'Let', 'lets'],
        ['damages_lines', 'Let', 'lets'],
        ['notes', 'Let', 'lets'],
    ],
    costs: ['fixes'],
    // A trip books a unit too, and has no link that names it.
    books: ['trips'],
});
(0, node_test_1.default)('COST-MANY-1: a unit names what its linked figures leave out, and adds up 50 records or none', async (t) => {
    const { world } = await (0, booking_slot_ui_world_js_1.visitWorld)('cost-many-left-out', release());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const { make, command, book, figures, clock } = (0, cost_many_world_js_1.letsWorld)(world, admin);
        const unlinked = async (unit) => (await figures(unit)).types[0].unlinkedBookings;
        const denied = async () => (await admin.query("SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='DENIED'")).rows[0].n;
        const first = await make('units', 'Unit 1');
        const second = await make('units', 'Unit 2');
        await make('lets', 'Names unit 1', { rented_unit: first });
        // What the release leaves out is named, whether or not a record exists.
        const start = await figures(first);
        strict_1.default.deepEqual(start.leftOut, [
            { entityId: (0, cost_many_world_js_1.entity)('checks'), reason: 'noCost' },
            { entityId: (0, cost_many_world_js_1.entity)('claims'), reason: 'chain' },
            { entityId: (0, cost_many_world_js_1.entity)('damages'), reason: 'chain' },
            { entityId: (0, cost_many_world_js_1.entity)('fixes'), reason: 'chain' },
            { entityId: (0, cost_many_world_js_1.entity)('trips'), reason: 'booksOnly' },
            { entityId: (0, cost_many_world_js_1.entity)('units'), reason: 'itself' },
        ], 'a linked type is left out without being named');
        strict_1.default.equal(start.types.length, 1);
        strict_1.default.deepEqual([
            start.types[0].status,
            start.types[0].records,
            start.types[0].relationIds,
            start.types[0].unlinkedBookings,
        ], ['ready', 1, [cost_many_world_js_1.RENTED_UNIT], { known: 0, certain: true }]);
        // The link left empty, then a link that names the other unit.
        const empty = await make('lets', 'Names no unit');
        const booked = await book(empty, first, '09:00', '12:00');
        strict_1.default.deepEqual(await unlinked(first), { known: 1, certain: true }, 'a booking with an empty link is left out in silence');
        const said = (0, record_invoiced_js_1.linkedFiguresWords)({ invoiced: undefined, posted: undefined }, await figures(first), (id) => id.split('_').at(-1), () => 'Rented unit', 'units').notes.join(' ');
        strict_1.default.match(said, /lets: counts only records whose Rented unit names this record; 1 booking of this record names no such link\./u);
        const other = await make('lets', 'Names unit 2', { rented_unit: second });
        const crossed = await book(other, first, '13:00', '17:00');
        strict_1.default.deepEqual(await unlinked(first), { known: 2, certain: true });
        // The other unit is not booked by either.
        strict_1.default.deepEqual(await unlinked(second), { known: 0, certain: true });
        await command(other, 'cancel', {
            bookingId: crossed.bookingId,
            bookingRevision: crossed.revision,
            reason: null,
        });
        strict_1.default.deepEqual(await unlinked(first), { known: 1, certain: true });
        // Somebody who may not read bookings: no number, and no denied read.
        const quiet = await denied();
        const permission = `${agent_world_js_1.NS}:permission.custom_lets_bookings`;
        const revoked = await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id::text', [permission]);
        strict_1.default.ok(revoked.rowCount, 'nobody could read bookings');
        strict_1.default.deepEqual(await unlinked(first), { known: 0, certain: false }, 'bookings nobody may read are said to be none');
        strict_1.default.equal(await denied(), quiet, 'looking records a denied read');
        await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])', [permission, revoked.rows.map((row) => row.role_id)]);
        // Out and back on the booking engine's own clock: an ended booking does
        // not say what it booked, so it is not called none.
        const { at, set } = await clock(booked.bookingId);
        const out = await command(empty, 'start', {
            bookingId: booked.bookingId,
            bookingRevision: booked.revision,
            effectiveAt: at(5),
            reason: 'Written down afterwards',
        });
        strict_1.default.deepEqual(await unlinked(first), { known: 1, certain: true });
        await set(60);
        await command(empty, 'return', {
            bookingId: booked.bookingId,
            bookingRevision: out.revision,
            reason: null,
        });
        strict_1.default.deepEqual(await unlinked(first), { known: 0, certain: false }, 'an ended booking with an empty link is said to be none');
        // One let names the second unit already; 50 are added up, 51 are not.
        for (let n = 2; n <= 50; n++)
            await make('lets', `Let ${String(n)}`, { rented_unit: second });
        const began = performance.now();
        const fifty = (await figures(second)).types[0];
        t.diagnostic(`50 linked records read in ${String(Math.round(performance.now() - began))} ms`);
        strict_1.default.deepEqual([fifty.status, fifty.records], ['ready', 50]);
        await make('lets', 'Let 51', { rented_unit: second });
        const more = (await figures(second)).types[0];
        strict_1.default.deepEqual([more.status, more.records, more.invoiced, more.cost], ['tooMany', 0, null, null], 'more linked records than are read give a figure');
    }
    finally {
        await admin.end();
        await world.close();
    }
});
