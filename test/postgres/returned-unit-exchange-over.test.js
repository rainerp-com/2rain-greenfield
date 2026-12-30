"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-195 (estimate 431 s)
/**
 * GREEN-TAG-1 (review round 4): after an exchange the booking is over, or the
 * record books the first unit again, and only then its own action brings the
 * unit in. The check it opens is about the unit the record had until that very
 * press, in the warning, on the check's own link and in who has the unit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_hires_js_1 = require("../helpers/booking-edges-hires.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const returned_unit_exchange_js_1 = require("../helpers/returned-unit-exchange.js");
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('returned-unit-over', (0, booking_edges_world_js_1.edgesRelease)((0, returned_unit_exchange_js_1.withChecks)())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
/** Nothing in Customize marks a no-show yet; the engine's own state is set. */
async function markNoShow(w, bookingId) {
    const admin = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await admin.connect();
    try {
        await admin.query('BEGIN');
        await admin.query("SET LOCAL session_replication_role = 'replica'");
        const { rowCount } = await admin.query("UPDATE platform.booking_commitments SET state='noShow' WHERE booking_id=$1 AND state='confirmed'", [bookingId]);
        strict_1.default.equal(rowCount, 1);
        await admin.query('COMMIT');
    }
    finally {
        await admin.end();
    }
}
for (const [code, type, why, over] of [
    [
        'V',
        booking_edges_hires_js_1.HIRES[1],
        'the booking is cancelled, the first unit still out',
        (_w, rent) => rent.cancel(),
    ],
    [
        'W',
        booking_edges_hires_js_1.HIRES[0],
        'the booking is cancelled, the units are stock',
        (_w, rent) => rent.cancel(),
    ],
    [
        'X',
        booking_edges_hires_js_1.HIRES[1],
        'the booking is marked as a no-show',
        (w, rent) => markNoShow(w, rent.bookingId()),
    ],
    [
        'Y',
        booking_edges_hires_js_1.HIRES[1],
        'the first unit is booked again before the record ends',
        async (_w, rent, first) => {
            await rent.giveBack();
            await rent.bookAgain(first);
        },
    ],
])
    (0, node_test_1.default)(`after an exchange the check is about the unit the record had: ${why}`, async () => {
        const w = await shared();
        const UNIT = booking_edges_hires_js_1.BOOKS[type];
        const CHECK = returned_unit_exchange_js_1.CHECKS[type];
        const [first, second] = (await (0, booking_edges_hires_js_1.loaders)(w, type, code));
        const rent = await (0, booking_edges_exchange_js_1.booked)(w, type, `Hire ${code}`, first, type === booking_edges_hires_js_1.HIRES[0]);
        // Booked again, the first one has to be back and checked before.
        const handedOver = code === 'Y';
        if (handedOver)
            await rent.handOver();
        await rent.act('start');
        const checked = await rent.exchangeTwice(second);
        strict_1.default.equal(checked !== null, handedOver);
        if (checked)
            await w.confirm(CHECK, 'pass', await w.review(CHECK, checked, 'pass'));
        await over(w, rent, first);
        const now = async (unit) => (await (0, booking_edges_exchange_js_1.holds)(w, unit)).filter((r) => !r.until).map((r) => r.holder);
        strict_1.default.deepEqual([await now(first), await now(second)], [[], [rent.id]]);
        const stood = await w.state(UNIT, first);
        const kind = type === booking_edges_hires_js_1.HIRES[0] ? 'Fleet units' : 'Trailers';
        strict_1.default.deepEqual(await w.warnings(type, rent.id, 'end'), [
            `The ${returned_unit_exchange_js_1.LABELS[type]} record it opens then has ${kind} Loader ${code}2, and this record no longer has it.`,
        ]);
        const reviewed = await w.review(type, rent.id, 'end');
        // The confirmation arrives twice: one unit back, one check of it.
        const key = (0, node_crypto_1.randomUUID)();
        const check = (await w.confirm(type, 'end', reviewed, key)).opened
            .recordId;
        const again = await w.confirm(type, 'end', reviewed, key).then(({ opened: made }) => made?.recordId ?? 'no check', (error) => String(error));
        strict_1.default.deepEqual(await (0, returned_unit_exchange_js_1.checksAbout)(w, CHECK, second), [check], 'one unit came back and has two checks');
        strict_1.default.equal(again, check, 'the second arrival is not the first one again');
        strict_1.default.deepEqual(await (0, returned_unit_exchange_js_1.checksAbout)(w, CHECK, first), checked ? [checked] : []);
        strict_1.default.equal(await w.state(UNIT, second), 'awaiting_check');
        const names = await (0, returned_unit_exchange_js_1.linkOf)(w, CHECK, check, 'loader');
        strict_1.default.deepEqual({ names, first: await now(first), second: await now(second) }, { names: second, first: [], second: [check] }, 'the check is about the unit the record gave away');
        const [was, is] = (await (0, booking_edges_exchange_js_1.holds)(w, second)).slice(-2);
        strict_1.default.deepEqual([was.holder, is.source], [rent.id, 'opened']);
        strict_1.default.equal(was.until, is.from, 'the unit was nobody’s for a moment');
        strict_1.default.equal(await w.state(UNIT, first), stood);
        strict_1.default.match(await w.move(UNIT, second, 'checked').then(() => 'free', (error) => error.message), new RegExp(`${returned_unit_exchange_js_1.LABELS[type]} Hire ${code} still holds it`, 'u'));
        // Written off without a step of its own, it lets go of that same one.
        await w.move(CHECK, check, 'write_off');
        strict_1.default.deepEqual(await now(second), []);
        await w.move(UNIT, second, 'checked');
        strict_1.default.equal(await w.state(UNIT, second), 'available');
    });
