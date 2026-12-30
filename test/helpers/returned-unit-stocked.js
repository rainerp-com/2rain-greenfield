"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.oneOnHand = oneOnHand;
exports.stockedRental = stockedRental;
/**
 * GREEN-TAG-1, DELIVER-UNIT-1: a unit that is stock, out with a customer of the
 * returned-unit company, and where its item stands.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
/** FIXTURE: one more on hand where the units of `make` are kept, posted a day
 * ago. */
async function oneOnHand({ world }, make) {
    const opening = (0, node_crypto_1.randomUUID)();
    const at = new Date(Date.now() - 86_400_000).toISOString();
    await world.create('inventory_transaction', {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'SETUP',
        reason_narrative: 'One unit on hand',
        source_id: opening,
        source_type: 'inventoryTransaction',
        state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
        type: `${agent_world_js_1.NS}:option.inventory_transaction_type_adjustment`,
    }, {}, opening);
    await world.create('inventory_transaction_line', {
        item_id: make.item,
        to_location_id: make.place,
        line_number: '1',
        quantity: '1',
        unit_id: 'EA',
    }, { transaction: opening });
    const post = (0, booking_edges_world_js_1.op)('inventory_transaction_post');
    strict_1.default.equal(await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.requiresIssueReview)(view, post))), false);
    await world.invoke('inventory_transaction_post', {
        recordId: opening,
        expectedRevision: 1,
    });
}
/** A stocked unit of a kind with two questions, out with a customer. */
async function stockedRental(w, code, from = 10, 
/** How many the place holds before the hand-over. */
onHand = 1) {
    const { world } = w;
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, [
        ['Brakes hold', true],
        ['No oil leaks', true],
    ]);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    for (let one = 0; one < onHand; one += 1)
        await oneOnHand(w, make);
    const name = `Rental ${code}`;
    /** Where the item stands, by place; places with none are left out. */
    const stock = async () => {
        const cell = (row, id) => row.values[`${agent_world_js_1.NS}:field.posted_stock_balance_${id}`];
        const rows = (await world.list(`${agent_world_js_1.NS}:query.posted_stock_balance_list`));
        return Object.fromEntries(rows
            .filter((row) => cell(row, 'item_id') === make.item &&
            Number(cell(row, 'posted_quantity')) !== 0)
            .map((row) => [
            String(cell(row, 'location_id')),
            Number(cell(row, 'posted_quantity')),
        ]));
    };
    strict_1.default.deepEqual(await stock(), { [make.place]: onHand });
    // The hire begins in ten minutes, after the opening stock was recorded.
    const rented = await w.rentOut(make, unit, name, from);
    /** The Return, and the assistant's, twenty minutes into the hire. */
    const later = (run) => w.atClock(30, run);
    const away = await stock();
    const { [make.place]: left, ...elsewhere } = away;
    strict_1.default.deepEqual(Object.values(elsewhere), [1]);
    strict_1.default.equal(left ?? 0, onHand - 1, 'the hand-over moved nothing in stock');
    return { w, make, unit, name, stock, away, later, ...rented };
}
