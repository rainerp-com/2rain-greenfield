"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bookedOut = exports.holds = exports.refused = void 0;
exports.booked = booked;
/**
 * BOOKING-EDGES-1 with UNIT-EXCHANGE-1: a record that books a unit, exchanges
 * it and returns it, pressed as its page presses it (`booking-edges-exchange*`).
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
/** A record of `type` that books `unit` from now on, with the presses of its
 * page. `stocked`: its role moves stock, so each press is reviewed first. */
async function booked(w, type, name, unit, stocked = false, links = {}, 
/** Another way to make the record, or one that is there already. */
existing) {
    const id = existing ??
        (await w.world.create(type, { name }, { ...links, loader: unit })).recordId;
    /** The record the last press opened. */
    let made = null;
    const press = async (verb, args, other, idempotencyKey) => {
        const operation = `${type}_loader_${verb}`;
        const reviewed = stocked && ['start', 'return', 'exchange'].includes(verb)
            ? await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.world.runtime.operationGateway.previewUnitStock(view, (0, booking_edges_world_js_1.op)(operation), id, String(args.bookingId), agent_world_js_1.COMPANY, ...(other ? [other] : [])))
            : null;
        const input = {
            recordId: id,
            expectedRevision: (await w.world.read(type, id)).revision,
            arguments: { ...args, ...reviewed?.arguments },
        };
        const send = () => w.world.invoke(operation, input, ...(idempotencyKey ? [{ idempotencyKey }] : []));
        const done = await send();
        // The same request again answers the same record.
        if (idempotencyKey) {
            const again = await send();
            if (again.opened?.recordId !== done.opened?.recordId)
                throw new Error('the same request answered another record');
        }
        made = done.opened?.recordId ?? null;
        return done.capabilityResult;
    };
    const until = new Date(Date.now() + 6 * 3_600_000)
        .toLocaleString('sv-SE', { timeZone: 'America/Edmonton' })
        .replace(' ', 'T');
    const book = async (resourceId) => {
        const held = await press('hold', {
            resourceId,
            quantity: '1',
            interval: { kind: 'now', end: until },
        });
        return press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
    };
    let { bookingId, revision } = await book(unit);
    const go = async (verb, other, key) => {
        ({ revision } = await press(verb, {
            bookingId,
            bookingRevision: revision,
            reason: null,
            ...(other ? { replacementResourceId: other } : {}),
        }, other, key));
    };
    return {
        id,
        handOver: () => go('start'),
        exchange: (other) => go('exchange', other),
        /** Sent twice; the record it opened, or null. */
        exchangeTwice: async (other) => {
            await go('exchange', other, (0, node_crypto_1.randomUUID)());
            return made;
        },
        /** What the review says of the stage the other one takes over. */
        stage: (other) => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.world.runtime.operationGateway.previewExchangeStage(view, (0, booking_edges_world_js_1.op)(`${type}_loader_exchange`), id, bookingId, agent_world_js_1.COMPANY, other)),
        giveBack: () => go('return'),
        /** The same record books this one from now on, in a booking of its own. */
        bookAgain: async (other) => {
            ({ bookingId, revision } = await book(other));
        },
        bookingId: () => bookingId,
        cancel: () => go('cancel'),
        /** One of its own actions; the unit it says it moves, and how. */
        act: async (action) => {
            const reviewed = await w.review(type, id, action);
            const line = reviewed.review.moveLines[0];
            if (reviewed.grant)
                await w.confirm(type, action, reviewed);
            return [line.targetRecordId, line.outcome];
        },
    };
}
/** The code a press is refused with, or null. */
const refused = async (run) => run.then(() => null, (error) => error.code ?? String(error));
exports.refused = refused;
/** The holds of a unit, with the source and the moment each began or ended.
 * HAS-NOW-1: a unit a booking handed over has a row of its own that points to
 * that booking, beside what a step or an exchange took: `bookedOut`. */
const holds = (w, unit) => holdRows(w, unit, "source <> 'booking'");
exports.holds = holds;
/** The records whose bookings have the unit out now. */
const bookedOut = async (w, unit) => (await holdRows(w, unit, "source='booking' AND let_go_at IS NULL")).map(({ holder }) => holder);
exports.bookedOut = bookedOut;
async function holdRows(w, unit, which) {
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    try {
        return (await admin.query(`SELECT holder_id::text AS holder, source, taken_at::text AS "from", let_go_at::text AS until
           FROM platform.record_holds WHERE held_id=$1 AND ${which} ORDER BY taken_at, hold_id`, [unit])).rows;
    }
    finally {
        await admin.end();
    }
}
