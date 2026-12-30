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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusal = void 0;
exports.stocked = stocked;
/** PROOF-1: the pumps of `proof-hire-stock-steps.ts` in stock, on a database. */
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_world_js_1 = require("./proof-world.js");
__exportStar(require("./proof-hire-stock-steps.js"), exports);
const op = (local) => `${proof_world_js_1.N}operation.${local}`;
/** The depot, the place "With customers" and three pumps in stock. */
async function stocked(w, 
/** Another set of three beside the first, and since when it is in stock. */
{ code = '', since, bought, } = {}) {
    const item = await w.create('item', {
        sku: `PUMP${code}`,
        name: `Pump${code}`,
        base_unit: 'EA',
    });
    const place = (code, name) => w.create('location', { code, name, type: `${proof_world_js_1.N}option.warehouse` });
    const depot = bought?.depot ?? (await place(`DEPOT${code}`, `Depot${code}`));
    const out = await place(`OUT${code}`, `With customers${code}`);
    if (bought)
        await bought.buy(item);
    else
        await (0, arrange_js_1.openingStock)(w.world, item, depot, '3', since);
    const pump = (name) => w.create(proof_hire_stock_steps_js_1.PUMP, { name: name + code }, { stock_item: item, kept_at: depot, out_at: out });
    const [p1, p2, p3] = [
        await pump('P-1'),
        await pump('P-2'),
        await pump('P-3'),
    ];
    /** Pieces at the Depot / pieces with customers, by the stock's own page. */
    const pieces = async () => {
        const rows = await w.world.list(`${proof_world_js_1.N}query.posted_stock_balance_list`);
        const at = (place) => rows
            .filter((r) => [item, place].every((id) => Object.values(r.values).includes(id)))
            .reduce((sum, r) => sum +
            Number(Object.entries(r.values).find(([k]) => /quantity/u.test(k))?.[1]), 0);
        return `${String(at(depot))}/${String(at(out))}`;
    };
    /** So many pieces taken out of stock where the customers have them, or at
     * another place, by the stock's own adjustment. */
    const writtenOff = async (quantity, from = out) => {
        const id = (0, node_crypto_1.randomUUID)();
        const now = new Date().toISOString();
        await w.world.create('inventory_transaction', {
            actor_id: 'office',
            recorded_at: now,
            source_id: id,
            source_type: 'inventoryTransaction',
            state: `${proof_world_js_1.N}option.inventory_transaction_state_draft`,
            effective_at: now,
            reason_code: 'LOST',
            reason_narrative: 'Lost at the customer',
            type: `${proof_world_js_1.N}option.inventory_transaction_type_adjustment`,
        }, {}, id);
        await w.create('inventory_transaction_line', {
            from_location_id: from,
            to_location_id: null,
            item_id: item,
            line_number: '1',
            quantity: `-${quantity}`,
            unit_id: 'EA',
        }, { transaction: id });
        return w.press('inventory_transaction_post', await w.onRecord('inventory_transaction', id));
    };
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const hire = async (customer, starts, ends, name = `Hire from ${starts}`) => {
        const id = await w.create(proof_hire_stock_steps_js_1.HIRE, {
            name,
            currency: 'CAD',
            starts_at: (0, proof_world_js_1.when)(starts),
            ends_at: (0, proof_world_js_1.when)(ends),
        }, { customer });
        let booking;
        const step = async (verb, args, other) => {
            // What moves in stock is reviewed first, as the page does it.
            const moves = ['start', 'return', 'exchange'].includes(verb)
                ? await w.world.runtime.entry.run(manager, (view) => w.world.runtime.operationGateway.previewUnitStock(view, op(`${proof_hire_stock_steps_js_1.HIRE}_pump_${verb}`), id, booking.bookingId, agent_world_js_1.COMPANY, ...(other ? [other] : [])))
                : null;
            const done = await w.press(`${proof_hire_stock_steps_js_1.HIRE}_pump_${verb}`, await w.onRecord(proof_hire_stock_steps_js_1.HIRE, id, { ...args, ...moves?.arguments }));
            if (verb !== 'changeInterval' && verb !== 'cancel')
                booking = done.capabilityResult;
            return done;
        };
        const now = () => ({
            bookingId: booking.bookingId,
            bookingRevision: booking.revision,
        });
        /** When it happened, where the person types an earlier time. */
        const happened = (at) => at ? { effectiveAt: at, reason: 'Written down later' } : { reason: null };
        return {
            id,
            booking: () => booking,
            move: (action) => w.move(proof_hire_stock_steps_js_1.HIRE, id, action),
            hold: (unit, from = starts, to = ends) => step('hold', {
                resourceId: unit,
                quantity: '1',
                interval: { kind: 'time', start: from, end: to },
            }),
            confirm: () => step('confirm', now()),
            cancel: () => step('cancel', { ...now(), reason: null }),
            out: (at) => step('start', { ...now(), ...happened(at) }),
            back: (at) => step('return', { ...now(), ...happened(at) }),
            exchange: (other, at) => step('exchange', { ...now(), replacementResourceId: other, ...happened(at) }, other),
            step,
            now,
            amounts: () => w.amounts(id),
            generate: () => w.generate(proof_hire_stock_steps_js_1.HIRE, id),
            page: () => w.page(proof_hire_stock_steps_js_1.HIRE, id),
        };
    };
    /** Agreed and booked. */
    const booked = async (customer, unit, starts, ends) => {
        const one = await hire(customer, starts, ends);
        await one.move('agree');
        await one.hold(unit);
        await one.confirm();
        return one;
    };
    return {
        item,
        depot,
        out,
        pump,
        p1,
        p2,
        p3,
        pieces,
        writtenOff,
        hire,
        booked,
    };
}
/** The code and sentence a press is refused with, or 'done'. */
const refusal = (run) => run.then(() => 'done', (error) => `${String(error.code)} ${error.message}`);
exports.refusal = refusal;
