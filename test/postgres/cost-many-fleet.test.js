"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-584 (estimate 199 s)
/**
 * COST-MANY-1, review round 2: in an ordinary rental company one unit's page
 * reads a plain "Together" although other units were rented out and came back.
 *
 * Three lets that name unit A have ended; the read no longer says what they
 * booked, but each names unit A, so each is counted there and the page says
 * so. A live booking of unit B by such a let is still said, and an ended one
 * by a let whose link is empty still leaves the answer not certain.
 *
 * Every name is an example; no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const record_invoiced_js_1 = require("../../apps/web/src/record-invoiced.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const cost_many_world_js_1 = require("../helpers/cost-many-world.js");
(0, node_test_1.default)('COST-MANY-1: rentals of another unit that have ended leave a plain Together', async () => {
    const { world } = await (0, booking_slot_ui_world_js_1.visitWorld)('cost-many-fleet', (0, cost_many_world_js_1.letsRelease)());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const { make, command, book, figures, clock } = (0, cost_many_world_js_1.letsWorld)(world, admin);
        const a = await make('units', 'Unit A');
        const b = await make('units', 'Unit B');
        /** The page's words for unit B, which has a cost of its own. */
        const said = async () => {
            const read = await figures(b);
            const words = (0, record_invoiced_js_1.linkedFiguresWords)({
                invoiced: undefined,
                posted: {
                    status: 'available',
                    cutover: '2031-01-01',
                    months: [],
                    totals: [
                        {
                            currency: 'CAD',
                            revenue: '0.00',
                            cost: '7.50',
                            margin: '-7.50',
                        },
                    ],
                },
            }, read, () => 'Lets', () => 'Rented unit', 'Units');
            return {
                bookings: read.types[0].unlinkedBookings,
                last: words.rows.at(-1)[0],
                notes: words.notes.join(' '),
            };
        };
        const lets = [];
        for (const [from, to] of [
            ['09:00', '09:30'],
            ['10:00', '10:30'],
            ['11:00', '11:30'],
        ]) {
            const id = await make('lets', 'Let from ' + from, { rented_unit: a });
            lets.push({ id, ...(await book(id, a, from, to)) });
        }
        const { at, set } = await clock(lets[0].bookingId);
        const outAndBack = async (one, start) => {
            await set(start + 10);
            const out = await command(one.id, 'start', {
                bookingId: one.bookingId,
                bookingRevision: one.revision,
                effectiveAt: at(start + 5),
                reason: 'Written down afterwards',
            });
            await set(start + 20);
            await command(one.id, 'return', {
                bookingId: one.bookingId,
                bookingRevision: out.revision,
                reason: null,
            });
        };
        for (const [index, one] of lets.entries())
            await outAndBack(one, index * 60);
        const quiet = await said();
        strict_1.default.deepEqual(quiet.bookings, { known: 0, certain: true });
        strict_1.default.equal(quiet.last, 'Together', 'ended rentals of another unit take the plain total away');
        strict_1.default.match(quiet.notes, /Records that name another record of Units are counted there\./u);
        // A let that names unit A holds unit B now: still said, never complete.
        const crossed = await make('lets', 'Names A, books B', { rented_unit: a });
        const live = await book(crossed, b, '13:00', '13:30');
        const now = await said();
        strict_1.default.deepEqual(now.bookings, { known: 1, certain: true }, 'a live booking by a let that names another unit is not said');
        strict_1.default.equal(now.last, 'Together, of the records counted here');
        // Back again, it is counted on unit A, which it names.
        await outAndBack({ id: crossed, ...live }, 4 * 60);
        strict_1.default.equal((await said()).last, 'Together');
        // An empty link says nothing: an ended booking may have been this unit.
        const empty = await make('lets', 'Names no unit');
        await outAndBack({ id: empty, ...(await book(empty, b, '15:00', '15:30')) }, 6 * 60);
        const unsure = await said();
        strict_1.default.deepEqual(unsure.bookings, { known: 0, certain: false }, 'an ended booking with an empty link is said to be none');
        strict_1.default.equal(unsure.last, 'Together, of the records counted here');
        strict_1.default.match(unsure.notes, /; some bookings could not be checked\./u);
    }
    finally {
        await admin.end();
        await world.close();
    }
});
