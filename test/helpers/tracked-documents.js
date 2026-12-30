"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refused = void 0;
exports.itemsOf = itemsOf;
exports.comesIn = comesIn;
exports.ledger = ledger;
const node_crypto_1 = require("node:crypto");
const line_stock_world_js_1 = require("./line-stock-world.js");
/** Followed items made from the world's own demo item. */
function itemsOf(w) {
    return async (mode, name) => {
        const seeded = (await w.world.read('item', w.item)).values;
        const recordId = (0, node_crypto_1.randomUUID)();
        const values = Object.fromEntries(Object.entries(seeded).filter(([key, value]) => value !== null &&
            !key.startsWith(`${line_stock_world_js_1.NS}derived_`) &&
            !key.endsWith('_search_text')));
        w.succeeded(await w.world.invoke('item_create', {
            recordId,
            values: {
                ...values,
                [`${line_stock_world_js_1.NS}field.item_sku`]: name,
                [`${line_stock_world_js_1.NS}field.item_name`]: name,
                [`${line_stock_world_js_1.NS}field.item_tracking`]: `${line_stock_world_js_1.NS}option.item_tracking_${mode}`,
            },
            relations: {},
        }));
        return recordId;
    };
}
/** Stock that comes in on the supplied adjustment, one line to a number. */
async function comesIn(world, itemId, location, lines, 
/** When it came in, for stock that has to have been there before. */
at = new Date().toISOString()) {
    const recordId = (0, node_crypto_1.randomUUID)();
    await world.create('inventory_transaction', {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: new Date().toISOString(),
        reason_code: 'SETUP',
        reason_narrative: 'Opening numbers',
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
        type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_adjustment`,
    }, {}, recordId);
    for (const [index, [number, quantity]] of lines.entries())
        await world.create('inventory_transaction_line', {
            item_id: itemId,
            to_location_id: location,
            line_number: String(index + 1),
            quantity,
            unit_id: 'EA',
            tracking_number: number,
        }, { transaction: recordId });
    const posted = await world.invoke('inventory_transaction_post', {
        recordId,
        expectedRevision: 1,
    });
    if (posted.outcome !== 'succeeded')
        throw new Error(`numbers did not come in: ${JSON.stringify(posted)}`);
}
const refused = async (promise) => {
    try {
        await promise;
    }
    catch (error) {
        return `${String(error.code)}: ${String(error)}`;
    }
    return 'not refused';
};
exports.refused = refused;
/** What PostgreSQL holds of an item by number and place. */
async function ledger(pool, itemId, home) {
    const { rows } = await pool.query(`SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan
       FROM platform.active_release_pointers LIMIT 1`, []);
    const movement = rows[0].plan.entities.find((e) => e.factStorage);
    const c = movement.factStorage.fieldColumns;
    const number = movement.columns.find((x) => x.canonicalFieldId?.endsWith('inventory_movement_tracking_number')).physicalName;
    const held = await pool.query(`SELECT coalesce("${number}",'-') || CASE "${c.locationId}"::text WHEN $2 THEN '' ELSE '@out' END AS key,
            trim_scale(sum("${c.quantityDelta}"))::text AS n
       FROM north_star_module."${movement.physicalTableName}"
      WHERE "${c.itemId}"::text=$1 GROUP BY 1 HAVING sum("${c.quantityDelta}")<>0 ORDER BY 1`, [itemId, home]);
    return Object.fromEntries(held.rows.map((r) => [r.key, r.n]));
}
