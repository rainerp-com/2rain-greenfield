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
// postgres-suite: postgres-306 (estimate 360 s)
/**
 * BOOKING-EDGES-1: a return and a repair that pass the unit on to a check
 * have it no longer, although an undo may follow; the undo takes the unit
 * again, and only while nobody else has it. And a step that takes a unit is
 * refused when the unit is not where the step starts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const one_day_js_1 = require("../helpers/one-day.js");
const NS = 'northstar.app';
const entity = (type) => `${NS}:entity.${type}`;
const step = (type, action, link, move, 
/** The owner's word: after it the record still has the unit. */
keeps) => ({
    kind: 'addLinkedStep',
    entity: entity(type),
    action,
    link: `${NS}:relation.${type}_${link}`,
    operation: (0, booking_edges_world_js_1.op)(`${three_in_one_setup_js_1.TYPES.unit}_action_${move}`),
    ...(keeps ? { keeps: true } : {}),
});
const CHANGES = [
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.unit),
        states: [
            { label: 'Being prepared', role: 'inProgress' },
            { label: 'Out', role: 'inProgress' },
            { label: 'Awaiting check', role: 'attention' },
        ],
        transitions: [
            { label: 'Prepare', from: 'Available', to: 'Being prepared' },
            { label: 'Hand out', from: 'Being prepared', to: 'Out' },
            { label: 'Hand out at once', from: 'Available', to: 'Out' },
            { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
            { label: 'Out again', from: 'Awaiting check', to: 'Out' },
            { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
            { label: 'Repair again', from: 'Awaiting check', to: 'In repair' },
            { label: 'Checked', from: 'Awaiting check', to: 'Available' },
        ],
    },
    {
        kind: 'addLink',
        entity: entity(three_in_one_setup_js_1.TYPES.rental),
        label: 'Unit out',
        target: entity(three_in_one_setup_js_1.TYPES.unit),
        required: false,
    },
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.rental),
        states: [
            { label: 'Prepared', role: 'inProgress' },
            { label: 'On hire', role: 'inProgress' },
        ],
        transitions: [
            { label: 'Prepare unit', from: 'Agreed', to: 'Prepared' },
            { label: 'Start hire', from: 'Prepared', to: 'On hire' },
            { label: 'End hire', from: 'On hire', to: 'Closed' },
            { label: 'Undo return', from: 'Closed', to: 'On hire' },
        ],
    },
    step(three_in_one_setup_js_1.TYPES.rental, 'Prepare unit', 'unit_out', 'prepare'),
    step(three_in_one_setup_js_1.TYPES.rental, 'Start hire', 'unit_out', 'hand_out', 'keeps'),
    step(three_in_one_setup_js_1.TYPES.rental, 'End hire', 'unit_out', 'take_to_check'),
    step(three_in_one_setup_js_1.TYPES.rental, 'Undo return', 'unit_out', 'out_again', 'keeps'),
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.job),
        states: [],
        transitions: [
            { label: 'Return unit for check', from: 'Unit in repair', to: 'Closed' },
            { label: 'Check failed again', from: 'Closed', to: 'Unit in repair' },
        ],
    },
    step(three_in_one_setup_js_1.TYPES.job, 'Return unit for check', 'fleet_unit', 'send_to_check'),
    step(three_in_one_setup_js_1.TYPES.job, 'Check failed again', 'fleet_unit', 'repair_again', 'keeps'),
];
const SET_UNIT = `${three_in_one_setup_js_1.TYPES.rental}_set_unit_out`;
const STOPPED = ['in_repair', 'being_prepared', 'out', 'awaiting_check'];
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-back', (0, booking_edges_world_js_1.edgesRelease)(CHANGES, STOPPED, (0, booking_edges_world_js_1.withLinkChange)(three_in_one_setup_js_1.TYPES.rental, 'unit_out'))));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error);
const at = (days) => `${(0, one_day_js_1.utcDay)(days)}T09:00`;
async function press(w, type, id, action, outcome, why) {
    const reviewed = await w.review(type, id, action);
    const line = reviewed.review.moveLines?.[0];
    strict_1.default.equal(line?.outcome, outcome, why);
    await w.confirm(type, action, reviewed);
}
/** The review says it cannot be done, and pressing it all the same does not. */
async function refused(w, type, id, action, why) {
    const before = await w.state(type, id);
    const reviewed = await w.review(type, id, action);
    strict_1.default.equal(reviewed.review.moveLines?.[0]?.outcome, 'wrongState', why);
    strict_1.default.equal(reviewed.grant, undefined, why);
    strict_1.default.notEqual(await refusal(w.confirm(type, action, {
        ...reviewed,
        input: {
            recordId: id,
            expectedRevision: (await w.world.read(type, id)).revision,
        },
    })), null, why);
    strict_1.default.equal(await w.state(type, id), before, why);
    return reviewed.review.moveLines[0];
}
async function prepared(w, code) {
    const make = await w.setting(code);
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
        unit_out: unit,
    });
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'prepare_unit', 'move', 'prepared');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'being_prepared');
    return { make, unit, rental };
}
async function onHire(w, code) {
    const one = await prepared(w, code);
    await press(w, three_in_one_setup_js_1.TYPES.rental, one.rental, 'start_hire', 'move', 'handed out');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, one.unit), 'out');
    return one;
}
async function freedByHand(w, unit, by, why) {
    const error = await refusal(w.move(three_in_one_setup_js_1.TYPES.unit, unit, by));
    strict_1.default.equal(error, null, `${why}: ${String(error)}`);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
}
(0, node_test_1.default)('a rental whose return can be undone holds its unit only until the return', async () => {
    const w = await shared();
    const { make, unit, rental } = await onHire(w, 'B1');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'move', 'could not end');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'awaiting_check');
    // Undone while the unit waits for its check: the rental holds it again.
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'undo_return', 'move', 'not undone');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'on_hire');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'out');
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'take_to_check');
    strict_1.default.equal((await refusal(w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'checked')))?.code, 'MODULE_RECORD_STILL_HELD', 'the rental is on hire again and does not hold its unit');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'alreadyMoved', 'no end');
    await freedByHand(w, unit, 'checked', 'a finished rental still holds its unit');
    // Checked and free: the undo starts from the check, so it takes nothing.
    await refused(w, three_in_one_setup_js_1.TYPES.rental, rental, 'undo_return', 'the rental went back on hire without its unit');
    // Out on another rental: it is not taken a second time.
    const next = await w.agreedRental(make, 'Rental B1 next', at(5), at(6), {
        unit_out: unit,
    });
    await press(w, three_in_one_setup_js_1.TYPES.rental, next, 'prepare_unit', 'move', 'not prepared');
    await press(w, three_in_one_setup_js_1.TYPES.rental, next, 'start_hire', 'move', 'not started');
    const line = await refused(w, three_in_one_setup_js_1.TYPES.rental, rental, 'undo_return', 'two rentals had one unit on hire');
    strict_1.default.deepEqual(line.heldBy, [
        { entityId: entity(three_in_one_setup_js_1.TYPES.rental), recordId: next },
    ]);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'out');
});
(0, node_test_1.default)('who has the unit is not told to a person who may not read that record, also where the step cannot be made', async () => {
    const w = await shared();
    const { make, unit, rental } = await onHire(w, 'B7');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'move', 'could not end');
    await freedByHand(w, unit, 'checked', 'the unit was not checked');
    const job = (await make.job('Job B7', unit)).recordId;
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, 'take_unit_in', 'move', 'not taken in');
    const undo = async () => (await w.review(three_in_one_setup_js_1.TYPES.rental, rental, 'undo_return')).review.moveLines?.map(({ outcome, heldBy }) => [outcome, heldBy]);
    const holder = (recordId) => [
        ['wrongState', [{ entityId: entity(three_in_one_setup_js_1.TYPES.job), recordId }]],
    ];
    strict_1.default.deepEqual(await undo(), holder(job));
    await w.without(`${three_in_one_setup_js_1.TYPES.job}_read`, async () => {
        strict_1.default.deepEqual(await undo(), holder(null), 'a record was named to somebody who may not read it');
    });
});
(0, node_test_1.default)('an undo reviewed while the unit was free is not used once another record has it', async () => {
    const w = await shared();
    const { make, unit, rental } = await onHire(w, 'B2');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'move', 'could not end');
    const early = await w.review(three_in_one_setup_js_1.TYPES.rental, rental, 'undo_return');
    strict_1.default.equal(early.review.moveLines?.[0]?.outcome, 'move');
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'checked');
    const next = await w.agreedRental(make, 'Rental B2 next', at(5), at(6), {
        unit_out: unit,
    });
    await press(w, three_in_one_setup_js_1.TYPES.rental, next, 'prepare_unit', 'move', 'not prepared');
    await press(w, three_in_one_setup_js_1.TYPES.rental, next, 'start_hire', 'move', 'not started');
    strict_1.default.equal((await refusal(w.confirm(three_in_one_setup_js_1.TYPES.rental, 'undo_return', early)))?.code, 'MODULE_LINKED_STEP_REFUSED');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
});
(0, node_test_1.default)('a job whose check can fail again holds its unit only while it repairs, and a job closed by hand holds none', async () => {
    const w = await shared();
    const make = await w.setting('B3');
    const unit = (await make.unit('Loader B3')).recordId;
    const job = async (name) => {
        const { recordId } = await make.job(name, unit);
        await w.move(three_in_one_setup_js_1.TYPES.job, recordId, 'open');
        return recordId;
    };
    // Never had the unit: closed by hand while it is free.
    await w.move(three_in_one_setup_js_1.TYPES.job, await job('Job B3 by hand'), 'close');
    const a = await job('Job B3');
    const take = (id) => press(w, three_in_one_setup_js_1.TYPES.job, id, 'take_unit_in', 'move', 'not taken in');
    await take(a);
    await press(w, three_in_one_setup_js_1.TYPES.job, a, 'return_unit_for_check', 'move', 'no return');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.job, a), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'awaiting_check');
    await press(w, three_in_one_setup_js_1.TYPES.job, a, 'check_failed_again', 'move', 'not reopened');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    strict_1.default.equal((await refusal(w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'back_in_service')))?.code, 'MODULE_RECORD_STILL_HELD');
    await press(w, three_in_one_setup_js_1.TYPES.job, a, 'return_unit_for_check', 'move', 'no return');
    await freedByHand(w, unit, 'checked', 'a finished job still holds its unit');
    // A later job is alone with it: two closed ones do not keep it back.
    const later = await job('Job B3 later');
    await take(later);
    await press(w, three_in_one_setup_js_1.TYPES.job, later, 'return_unit_to_service', 'move', 'a closed job kept the unit in repair');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('a prepared rental whose unit was changed does not go on hire without it', async () => {
    const w = await shared();
    const { make, unit, rental } = await prepared(w, 'B4');
    const second = (await make.unit('Loader B4 second')).recordId;
    await w.relink(SET_UNIT, three_in_one_setup_js_1.TYPES.rental, rental, second);
    const line = await refused(w, three_in_one_setup_js_1.TYPES.rental, rental, 'start_hire', 'the rental went on hire with a unit that stayed available');
    strict_1.default.equal(line.heldBy, undefined);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, second), 'available');
    // Nobody holds the first one any more; the second is prepared by hand.
    await w.move(three_in_one_setup_js_1.TYPES.unit, second, 'prepare');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'start_hire', 'move', 'not started');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, second), 'out');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'being_prepared');
});
/** Another block's caller of the hold writer, which this branch does not have:
 * its facts are planted as it leaves them, the writer is asked as the runtime
 * login asks, and everything is gone again with the ROLLBACK. */
async function asCaller(w, run) {
    const who = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve({
        release: view.release.releaseId,
        tenant_id: view.tenantId,
        environment_id: view.environmentId,
        principal_id: view.principalId,
    }));
    const sql = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await sql.connect();
    try {
        await sql.query('BEGIN');
        for (const [name, value] of Object.entries({
            tenant_id: who.tenant_id,
            environment_id: who.environment_id,
            principal_id: who.principal_id,
            creation_action: (0, booking_edges_world_js_1.op)('another_block'),
        }))
            await sql.query('SELECT set_config($1,$2,true)', [
                `north_star.${name}`,
                value,
            ]);
        const asked = async (run) => {
            await sql.query('SET LOCAL ROLE north_star_runtime');
            const answer = await run();
            await sql.query('RESET ROLE');
            return answer;
        };
        await run({
            plant: async (text, values) => {
                await sql.query('SET LOCAL session_replication_role = replica');
                await sql.query(text, values);
                await sql.query('SET LOCAL session_replication_role = origin');
            },
            write: async (...values) => {
                await sql.query('SAVEPOINT asked');
                return asked(async () => {
                    const error = await refusal(sql.query(`SELECT platform.record_hold_write(${[who.release, ...values].map((_, i) => `$${String(i + 1)}`).join()})`, [who.release, ...values]));
                    if (error)
                        await sql.query('ROLLBACK TO SAVEPOINT asked');
                    return error?.message ?? null;
                });
            },
            holders: (unit) => asked(async () => (await sql.query('SELECT north_star_internal.record_holds_of($1,$2,$3,$4,$5,$6,$7) AS holds', [
                who.release,
                entity(three_in_one_setup_js_1.TYPES.unit),
                unit,
                [RENTAL_LINK],
                STOPPED.map((state) => `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_${state}`),
                null,
                null,
            ])).rows[0].holds.holders.map((one) => one.recordId)),
            rows: async (unit) => (await sql.query(`SELECT holder_id::text AS holder, source, let_go_at IS NULL AS open, coalesce(let_go_at,taken_at)::text AS at
               FROM platform.record_holds WHERE held_id=$1 ORDER BY let_go_at NULLS LAST, taken_at`, [unit])).rows,
        });
    }
    finally {
        await sql.query('ROLLBACK').catch(() => undefined);
        await sql.end();
    }
}
const RENTAL_LINK = `${NS}:relation.${three_in_one_setup_js_1.TYPES.rental}_unit_out`;
(0, node_test_1.default)('an exchange inside the booking moves the hold to the other unit at its instant; the link stays, and nobody else may say so', async () => {
    const w = await shared();
    const make = await w.setting('B5');
    const [first, second] = [
        (await make.unit('Loader B5')).recordId,
        (await make.unit('Loader B5 second')).recordId,
    ];
    const rental = await w.agreedRental(make, 'Rental B5', at(1), at(3), {
        unit_out: first,
    });
    // This company's rentals do not go on hire with an open booking of their
    // own, so another one books, and its booking is made this rental's below.
    const booker = await w.agreedRental(make, 'Rental B5 booker', at(1), at(3));
    const { bookingId } = await w.book(booker, first, at(1), at(3));
    const other = await w.agreedRental(make, 'Rental B5 other', at(8), at(9));
    await w.book(other, second, at(8), at(9));
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'prepare_unit', 'move', 'not prepared');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'start_hire', 'move', 'not started');
    await asCaller(w, async ({ plant, write, holders, rows }) => {
        const instant = '2026-01-02T03:04:05.000Z';
        await plant('UPDATE platform.booking_owner_cursors SET record_id=$1 WHERE record_id=$2', [rental, booker]);
        // The booking's last event, as the engine's own `swap` leaves it.
        await plant(`WITH next AS (
         UPDATE platform.booking_commitments f
            SET state='inUse', out_quantity=f.quantity, revision=f.revision+1,
                resource_key=d.resource_key, assigned_unit_key=d.resource_key
           FROM platform.booking_commitments was, platform.booking_resources d
          WHERE f.booking_id=$1 AND was.booking_id=$1 AND d.record_id=$2
          RETURNING f.*, was.resource_key AS was_key)
       INSERT INTO platform.booking_history (tenant_id,environment_id,booking_id,revision,owner_key,cursor_value,
           before_fact,after_fact,operation,effective_at,recorded_at,receipt_id)
       SELECT tenant_id,environment_id,booking_id,revision,owner_key,1000000,
              jsonb_build_object('state','inUse','resource_key',was_key),to_jsonb(next),'swap',$3,now(),gen_random_uuid() FROM next`, [bookingId, second, instant]);
        const exchange = (holder, unit, when) => write('exchanged', entity(three_in_one_setup_js_1.TYPES.rental), holder, RENTAL_LINK, (0, booking_edges_world_js_1.op)('exchange'), bookingId, unit, when);
        strict_1.default.deepEqual(await holders(first), [rental]);
        const why = 'a unit was written as held that the booking does not name';
        strict_1.default.equal(await exchange(rental, first, instant), 'recordHold.noExchange', why);
        strict_1.default.equal(await exchange(rental, second, '2026-01-02T03:04:06.000Z'), 'recordHold.noExchange', why);
        // Somebody else's booking: that record has nothing, and gets nothing.
        strict_1.default.equal(await exchange(other, second, instant), null);
        strict_1.default.deepEqual(await holders(second), []);
        strict_1.default.equal(await exchange(rental, second, instant), null);
        strict_1.default.deepEqual(await holders(first), []);
        strict_1.default.deepEqual(await holders(second), [rental]);
        const [ended, begun] = [
            (await rows(first)).at(-1),
            (await rows(second)).at(-1),
        ];
        strict_1.default.equal(ended.open, false);
        strict_1.default.deepEqual({ ...begun, at: ended.at }, { holder: rental, source: 'exchange', open: true, at: ended.at });
        strict_1.default.equal(new Date(ended.at).toISOString(), instant);
        strict_1.default.equal(begun.at, ended.at);
        // Returned, the unit is this record's still, until its own action says
        // otherwise (round 8); a booking that names another one is no reason.
        await plant("UPDATE platform.booking_commitments SET state='returned', out_quantity=NULL WHERE booking_id=$1", [bookingId]);
        strict_1.default.deepEqual(await holders(second), [rental]);
        await plant(`UPDATE platform.booking_commitments f SET resource_key=d.resource_key, assigned_unit_key=d.resource_key
         FROM platform.booking_resources d WHERE f.booking_id=$1 AND d.record_id=$2`, [bookingId, first]);
        strict_1.default.deepEqual(await holders(second), []);
    });
});
(0, node_test_1.default)('a step that opens a record about its unit passes the hold on to it at the same moment, and nobody else may', async () => {
    const w = await shared();
    const { make, unit, rental } = await onHire(w, 'B6');
    const job = async (name, on) => (await make.job(name, on)).recordId;
    const opened = await job('Job B6', unit);
    const elsewhere = await job('Job B6 elsewhere', (await make.unit('Loader B6 other')).recordId);
    await asCaller(w, async ({ plant, write, holders, rows }) => {
        const occurred = (record, type, kind) => plant(`INSERT INTO platform.record_creation_occurrences
           (tenant_id,environment_id,writer_xid,request_id,action_id,record_type,record_id,company_id,kind,from_state,to_state)
         SELECT tenant_id,environment_id,pg_current_xact_id(),gen_random_uuid(),$3,$2,$1,company_id,$4,$5,$6
           FROM platform.record_creation_occurrences WHERE record_id=$1 LIMIT 1`, [
            record,
            type,
            (0, booking_edges_world_js_1.op)('another_block'),
            kind,
            ...(kind === 'created' ? [null, null] : ['state.a', 'state.b']),
        ]);
        const open = (holder) => write('opened', entity(three_in_one_setup_js_1.TYPES.job), holder, `${NS}:relation.${three_in_one_setup_js_1.TYPES.job}_fleet_unit`, (0, booking_edges_world_js_1.op)('end_hire'), null, null, null, rental, RENTAL_LINK);
        const why = 'a record was given a unit without having been opened about it';
        // Made earlier; then made now, but the rental made no move.
        strict_1.default.equal(await open(opened), 'recordHold.notOpened', why);
        await occurred(opened, entity(three_in_one_setup_js_1.TYPES.job), 'created');
        await occurred(elsewhere, entity(three_in_one_setup_js_1.TYPES.job), 'created');
        strict_1.default.equal(await open(opened), 'recordHold.notOpened', why);
        await occurred(rental, entity(three_in_one_setup_js_1.TYPES.rental), 'transitioned');
        strict_1.default.equal(await write('moved', entity(three_in_one_setup_js_1.TYPES.rental), rental, null, (0, booking_edges_world_js_1.op)('another_block')), null);
        strict_1.default.equal(await open(elsewhere), 'recordHold.notOpened', why);
        strict_1.default.deepEqual(await holders(unit), [rental]);
        strict_1.default.equal(await open(opened), null);
        strict_1.default.deepEqual(await holders(unit), [opened]);
        const [last, now] = (await rows(unit)).slice(-2);
        strict_1.default.deepEqual([last.holder, last.open, now.holder, now.source, now.open], [rental, false, opened, 'opened', true]);
        strict_1.default.equal(last.at, now.at);
        // Finished, cancelled or archived, it lets go like any other.
        strict_1.default.equal(await write('letGo', entity(three_in_one_setup_js_1.TYPES.job), opened, null, (0, booking_edges_world_js_1.op)('finish')), null);
        strict_1.default.deepEqual(await holders(unit), []);
    });
});
