"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.madeSteps = madeSteps;
const made_plan_js_1 = require("./made-plan.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const short = (id, type) => id.slice((0, part_for_record_designs_js_1.field)(`${type}_`).length);
/** MADE-PLAN-1: a person's steps in a business that makes things. */
function madeSteps(w) {
    const { world, main, customer } = w;
    /** A parts list of an item: [part, quantity], or a list built inside it. */
    const partsList = async (name, makes, parts, more = {}) => {
        const { recordId } = await world.create(made_plan_js_1.LIST, { name, ...more }, makes ? { makes_item: makes } : {});
        for (const [item, qty] of parts)
            await world.create(`${made_plan_js_1.LIST}_lines`, { line_number: String(parts.findIndex((p) => p[0] === item) + 1), qty }, { parent: recordId, item });
        return recordId;
    };
    /** A customer's open order. */
    const sale = async (name, goods, day, draft = false) => {
        const { recordId } = await world.create(made_plan_js_1.SALE, { name, ...(day && { [short(made_plan_js_1.NEEDED_ON, made_plan_js_1.SALE)]: day }) }, { customer, location: main });
        for (const [k, [product, sold]] of goods.entries())
            await world.create(`${made_plan_js_1.SALE}_lines`, { line_number: String(k + 1), description: 'Goods', sold }, { parent: recordId, product });
        if (!draft)
            await w.move(made_plan_js_1.SALE, recordId, 'open');
        return recordId;
    };
    /** Some of an item on the shelf, through an order that arrived. */
    const stock = async (item, quantity, cost = '1') => {
        const name = `Stock ${item.slice(0, 8)} ${quantity}`;
        const { recordId, lines } = await w.order(name, [
            { item, quantity, rate: cost },
        ]);
        await w.receive(await w.arrival(`Truck ${name}`, recordId, [
            { item, quantity, origin: lines[0], cost },
        ]));
        await w.move('custom_orders', recordId, 'close');
    };
    /** Every record that makes something, with its lines, as stored. */
    const jobs = async (pool) => {
        const h = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
        const l = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
        const { rows } = await pool.query(`SELECT h.record_id::text AS id, h.${h.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_name`))} AS name,
              h.${h.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`))}::text AS makes,
              trim_scale(h.${h.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_how_many`))})::text AS many,
              h.${h.column(made_plan_js_1.DUE)}::text AS due,
              h.${h.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_list`))}::text AS list,
              (SELECT coalesce(json_agg(json_build_array(l.${l.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_product`))}::text,
                        trim_scale(l.${l.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_needed`))})::text) ORDER BY l.${l.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_line_number`))}), '[]')
                 FROM ${l.name} l WHERE l.${l.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`))} = h.record_id AND l.archived_at IS NULL) AS parts
         FROM ${h.name} h WHERE h.archived_at IS NULL ORDER BY name`);
        return rows;
    };
    return { partsList, sale, stock, jobs };
}
