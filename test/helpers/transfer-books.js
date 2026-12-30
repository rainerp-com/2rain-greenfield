"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transfers = void 0;
const node_crypto_1 = require("node:crypto");
/** MOVE-IN-BOOKS-1: a transfer between two places, entered by hand. */
const transfers = ({ world, ns }) => async (lines, at = new Date().toISOString(), id = (0, node_crypto_1.randomUUID)()) => {
    await world.create('inventory_transaction', {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'MOVE',
        reason_narrative: 'It came back to the second yard',
        source_id: id,
        source_type: 'inventoryTransaction',
        state: `${ns}option.inventory_transaction_state_draft`,
        type: `${ns}option.inventory_transaction_type_transfer`,
    }, {}, id);
    for (const [index, line] of lines.entries())
        await world.create('inventory_transaction_line', {
            item_id: line.item,
            from_location_id: line.from,
            to_location_id: line.to,
            line_number: String(index + 1),
            quantity: line.quantity ?? '1',
            unit_id: 'EA',
            ...(line.number === undefined
                ? {}
                : { tracking_number: line.number }),
        }, { transaction: id });
    return {
        operation: 'inventory_transaction_post',
        recordId: id,
        expectedRevision: 1,
    };
};
exports.transfers = transfers;
