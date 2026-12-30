"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.iso = exports.FAULT_STEPS = void 0;
exports.lateHires = lateHires;
/**
 * HIRE-FAULTS-2: pumps in stock, hired out in the week that has just passed,
 * so that the agreed hours are over by the real clock. Stock is put right at
 * the moment a person does it, never at one to come.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_corrections_js_1 = require("./hire-corrections.js");
const pause_steps_js_1 = require("./pause-steps.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_hire_stock_js_1 = require("./proof-hire-stock.js");
const proof_world_js_1 = require("./proof-world.js");
exports.FAULT_STEPS = [
    ...proof_hire_stock_js_1.STOCK_STEPS,
    {
        name: 'A hand-over or a return can be corrected',
        draft: (authored) => (0, booking_slot_corrections_js_1.draftSlotCorrections)((0, booking_slot_corrections_js_1.slotCorrectionsTargets)(authored), {
            action: 'allowCorrections',
            slotId: proof_hire_stock_js_1.SLOT,
        }),
    },
    {
        name: 'Down time of the pump on a hire',
        draft: (authored) => (0, booking_slot_pause_js_1.draftSlotPause)((0, booking_slot_pause_js_1.slotPauseTargets)(authored), {
            action: 'recordDownTime',
            slotId: proof_hire_stock_js_1.SLOT,
        }),
    },
    proof_hire_stock_js_1.deliveredHandsOver,
];
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ROLE = `${proof_hire_stock_js_1.HIRE}_pump`;
const iso = (civil) => new Date((0, proof_world_js_1.at)(civil)).toISOString();
exports.iso = iso;
async function lateHires(w) {
    const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    /** Day 1 was five days ago; today is day 6. */
    const d = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n - 6).slice(0, 11) + time;
    /** The page of a hire, posted to as a browser does. */
    const page = (id) => ({
        post: async (values) => {
            const url = w.urlOf(proof_hire_stock_js_1.HIRE, id);
            const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...manager.headers, origin: url.origin },
                body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
        },
    });
    const neverHappened = async (id) => {
        const said = await (await (0, hire_corrections_js_1.put)(page(id), 'never', undefined, ROLE)).press();
        strict_1.default.match(said, /data-task-result|: done/u, said.slice(-700));
    };
    const bookingOf = async (id) => {
        const { rows } = await w.pool.query(`SELECT f.booking_id AS id, f.revision::int, f.state FROM platform.booking_commitments f
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1`, [id]);
        return rows[0];
    };
    /** What a page read now would press with. */
    const read = async (id) => {
        const now = await bookingOf(id);
        return { bookingId: now.id, bookingRevision: now.revision };
    };
    const sweep = () => w.pool.query('SELECT platform.booking_sweep_due(128)');
    let set = 0;
    /** Three pumps of its own; a hire agreed for days 1 to `to`. */
    const pumps = async () => {
        set += 1;
        const y = await (0, proof_hire_stock_js_1.stocked)(w, {
            code: `-F${String(set)}`,
            since: (0, exports.iso)(d(0, '06:00')),
        });
        const booked = async (customer, pump, from = d(1), to = d(4)) => {
            await w.clock(d(0, '07:00'));
            const one = await y.booked(customer, pump, from, to);
            await w.clock(Date.now());
            return one;
        };
        return { ...y, booked, bookedNow: y.booked };
    };
    const press = (one, civil, given) => one.step('start', {
        ...given,
        effectiveAt: (0, exports.iso)(civil),
        reason: 'It did leave',
    });
    /** The same press sent twice, as a browser that lost the answer does. */
    const pressTwice = async (one, civil, given) => {
        const operation = `${ROLE}_start`;
        const moves = await w.world.runtime.entry.run(manager, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${operation}`, one.id, given.bookingId, agent_world_js_1.COMPANY));
        const input = await w.onRecord(proof_hire_stock_js_1.HIRE, one.id, {
            ...given,
            effectiveAt: (0, exports.iso)(civil),
            reason: 'It did leave',
            ...moves?.arguments,
        });
        const idempotencyKey = (0, node_crypto_1.randomUUID)();
        const send = async () => {
            const done = await w.world.invoke(operation, input, {
                idempotencyKey,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done.capabilityResult;
        };
        return [await send(), await send()];
    };
    const pauses = (0, pause_steps_js_1.pauseSteps)(w, { local: proof_hire_stock_js_1.HIRE, tools: 'Pump' });
    /** Handed over, taken back; still with the page as it was read then. */
    const takenBack = async (one, civil = d(1)) => {
        await one.out((0, exports.iso)(civil));
        await neverHappened(one.id);
        return read(one.id);
    };
    const back = async (one, civil) => one.step('return', {
        ...(await read(one.id)),
        effectiveAt: (0, exports.iso)(civil),
        reason: 'Written down later',
    });
    const DELIVERED = `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.JOB}_action_delivered`;
    /** What a job's Delivered says before the yes, with the time it really was. */
    const delivery = async (hire, civil) => {
        const job = await w.create(proof_hire_stock_js_1.JOB, { name: `Deliver ${civil}` }, { hire });
        const { entry, operationGateway, operationMediation } = w.world.runtime;
        return entry.run(manager, (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), DELIVERED, job, agent_world_js_1.COMPANY, undefined, undefined, { at: (0, exports.iso)(civil), reason: 'Written down later' }));
    };
    const delivered = async (hire, civil) => {
        const prepared = await delivery(hire, civil);
        const { entry, operationGateway, operationMediation } = w.world.runtime;
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
        const done = await entry.run(manager, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: DELIVERED,
            input: prepared.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: prepared.grant,
        }, operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const billed = async (one, expected) => {
        strict_1.default.equal(await one.generate(), 'succeeded');
        strict_1.default.deepEqual(await w.amounts(one.id), expected);
    };
    return {
        d,
        pumps,
        press,
        pressTwice,
        pauses,
        takenBack,
        back,
        delivered,
        delivery,
        billed,
        read,
        sweep,
        bookingOf,
        page,
        neverHappened,
    };
}
