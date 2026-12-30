"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.itemIn = void 0;
exports.countOrder = countOrder;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const agent_world_js_1 = require("../agent/agent-world.js");
/** COUNT-ORDER-1: counts of one shelf posted in any order, and what the ledger
 * holds afterwards, added up in PostgreSQL and never read from a page. */
function countOrder(pool, storage, c, place, company = agent_world_js_1.COMPANY) {
    const entity = (local) => storage.entities.find(({ entityId }) => entityId.endsWith(`:entity.${local}`));
    const movement = entity('inventory_movement');
    const m = (name) => (0, fulfillment_js_1.fulfillmentColumn)(movement, `inventory_movement_${name}`);
    const onHand = async (item, at = place, number) => (await pool.query(`SELECT trim_scale(coalesce(sum(${m('quantity_delta')}),0))::text AS held
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
          WHERE ${m('item_id')}=$1 AND ${m('location_id')}=$2
            AND ${movement.legalEntity.column}=$4
            AND ($3::text IS NULL OR ${number === undefined ? '$3' : m('tracking_number')}=$3)`, [item, at, number ?? null, company])).rows[0].held;
    /** Posts what was reviewed, as a person who read what the page said. */
    const post = async (step) => {
        const shown = await c.preview(step);
        return c.confirm(step, shown);
    };
    /** 'posted', or the code and the words of the refusal. */
    const outcome = async (step) => {
        try {
            strict_1.default.equal((await post(step)).outcome, 'succeeded');
            return { code: 'posted', words: '' };
        }
        catch (error) {
            strict_1.default.ok(error instanceof inventory_posting_error_js_1.InventoryPostingError, String(error));
            return {
                code: error.code,
                words: String(error.details.sentence ?? error.message),
            };
        }
    };
    /** Goods written down by hand: `at` when they came or went. */
    const adjust = async (item, quantity, options = {}) => {
        const { at, ...line } = options;
        const step = await c.adjustment([{ item, quantity, ...line }], 'FOUND', at);
        strict_1.default.equal((await post(step)).outcome, 'succeeded');
    };
    /** Two counts of the same shelf, both read before either is posted. */
    const pair = async (monday, tuesday = monday, location = place) => ({
        monday: await c.reviewed(monday, { location }),
        tuesday: await c.reviewed(tuesday, { location }),
    });
    const count = entity('stock_count');
    const field = (name) => (0, fulfillment_js_1.fulfillmentColumn)(count, `stock_count_${name}`);
    const numberOf = async (step) => (await pool.query(`SELECT ${field('number')} AS number FROM ${(0, fulfillment_js_1.fulfillmentTable)(count)} WHERE record_id=$1`, [step.recordId])).rows[0].number;
    return { adjust, count, field, numberOf, onHand, outcome, pair, post };
}
/** An item kept in another unit than a piece. */
const itemIn = async (world, ns, unit) => {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await world.invoke('item_create', {
        recordId,
        relations: {},
        values: {
            [ns + 'field.item_sku']: 'IN-' + unit,
            [ns + 'field.item_name']: 'Kept in ' + unit,
            [ns + 'field.item_base_unit']: unit,
        },
    });
    strict_1.default.equal(made.outcome, 'succeeded');
    return recordId;
};
exports.itemIn = itemIn;
