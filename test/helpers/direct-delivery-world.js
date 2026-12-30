"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusal = exports.STOCK = exports.SEND_BACK = exports.RECEIVE = void 0;
exports.directBooks = directBooks;
exports.stockDifference = stockDifference;
exports.directSteps = directSteps;
/**
 * DROP-SHIP-1: the steps a person takes in a business whose supplier can
 * deliver straight to the customer, over the world of PART-FOR-JOB-1.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = require("pg");
const index_js_1 = require("../../packages/customization/src/index.js");
const ordered_for_read_js_1 = require("../../packages/postgres-provider/src/ordered-for-read.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const direct_delivery_designs_js_1 = require("./direct-delivery-designs.js");
const part_for_record_books_js_1 = require("./part-for-record-books.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.RECEIVE = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.ARRIVAL}_action_receive_stock`;
exports.SEND_BACK = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.SENT}_action_move_goods`;
exports.STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
/** The books of the company, with goods that can go back in them. */
async function directBooks(w, pool) {
    const books = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
    await books.books.enable(exports.STOCK.returnOperationId);
    await books.books.enable(exports.SEND_BACK);
    return books;
}
/** The database's own comparison of goods, costs and books, to the cent. */
async function stockDifference(w, pool) {
    const db = await pool.connect();
    try {
        await db.query('BEGIN');
        await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", w.scope.slice(0, 2));
        const { rows } = await db.query('SELECT difference::text, first_movement AS first FROM north_star_internal.stock_books_reconcile($1)', [w.scope[2]]);
        return rows;
    }
    finally {
        await db.query('ROLLBACK');
        db.release();
    }
}
function directSteps(w, pool, 
/** What the customer pays for each unit, where the design bills it. */
price) {
    /** A job whose lines (item, needed, delivered by the supplier) are open. */
    const job = async (name, parts, open = true) => {
        const made = await w.job(name, parts.map(([item, needed]) => [item, needed]), true, 'Part', price);
        await change(part_for_record_designs_js_1.JOB, made.recordId, { [direct_delivery_designs_js_1.SITE]: '12 Sample Road' });
        for (const [k, [, , direct]] of parts.entries())
            if (direct)
                await change(`${part_for_record_designs_js_1.JOB}_lines`, made.lines[k], { [direct_delivery_designs_js_1.DIRECT]: true });
        if (open)
            await w.move(part_for_record_designs_js_1.JOB, made.recordId, 'open');
        return made;
    };
    const change = async (type, recordId, patch) => w.world.invoke(`${type}_update`, {
        recordId,
        expectedRevision: (await w.world.read(type, recordId)).revision,
        patch,
    });
    /** What the person reads before the yes, and the yes itself. */
    const review = (operationId, recordId) => w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
    const confirm = (operationId, reviewed, idempotencyKey = crypto.randomUUID()) => w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.review.input,
        confirmationGrant: reviewed.grant,
        idempotencyKey,
    }, w.runtime.operationMediation.issueInvocation(view, 'UI')));
    /** What an order's page says of its first line. */
    const purpose = async (order) => {
        // As the page reads it: without the rights of the test's own login.
        const reader = new pg_1.Pool({
            ...pool.options,
            user: 'north_star_runtime',
            max: 4,
        });
        const orderedFor = (0, ordered_for_read_js_1.orderedForRead)(w.runtime.queryGateway, reader);
        const read = await w.runtime.entry
            .run(w.manager, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => orderedFor.forOrder(view, agent_world_js_1.COMPANY, {
            entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
            recordId: order,
        })))
            .finally(() => reader.end());
        strict_1.default.ok(read?.status === 'ready', JSON.stringify(read));
        return read.lines[0].says;
    };
    const movement = w.table((0, part_for_record_designs_js_1.entity)('inventory_movement'));
    const at = (name) => movement.column((0, part_for_record_designs_js_1.field)(`inventory_movement_${name}`));
    /** Every movement of an item, in book order, and what then lies anywhere. */
    const moved = async (item) => (await pool.query(`SELECT trim_scale(${at('quantity_delta')})::text AS delta, ${at('effective_at')} AS at
           FROM ${movement.name} WHERE ${at('item_id')}::text = $1
          ORDER BY ${at('effective_at')}, ${at('recorded_at')}`, [item])).rows;
    const onHand = async (item) => (await moved(item)).reduce((sum, m) => sum + Number(m.delta), 0);
    /** Frozen cents of each movement of an item, in the order they were booked. */
    const cents = async (item) => (await pool.query(`SELECT k.minor_delta::text AS minor FROM platform.inventory_movement_facts m
           JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE m.item_id = $1 ORDER BY m.recorded_at`, [item])).rows.map((r) => Number(r.minor) / 100);
    /** What the record cost, as its own page says it. */
    const cost = async (recordId) => {
        const pl = (await w.world.read(part_for_record_designs_js_1.JOB, recordId)).costObjectProfitAndLoss;
        strict_1.default.equal(pl?.status, 'available', JSON.stringify(pl));
        return pl.totals?.[0]?.cost ?? '0.00';
    };
    /** The slips of a job, with their stage, oldest first. */
    const slipEntity = w.storage.entities.find((e) => e.entityId === exports.STOCK.slipEntityId);
    const forJob = w.storage.relations.find((r) => r.sourceEntityId === exports.STOCK.slipEntityId &&
        r.targetEntityId === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).relationColumn.physicalName;
    const stage = [
        ...slipEntity.columns.map((c) => [c.canonicalFieldId, c.physicalName]),
        ...slipEntity.derivedStateFields.map((c) => [c.fieldId, c.physicalName]),
    ].find(([id]) => id?.includes(':derived_state_field.'))?.[1];
    const slips = async (jobId) => (await pool.query(`SELECT record_id::text AS id, regexp_replace(${stage}, '^.*_', '') AS state
           FROM north_star_module.${slipEntity.physicalTableName}
          WHERE ${forJob} = $1 ORDER BY 1`, [jobId])).rows;
    return {
        job,
        change,
        review,
        confirm,
        moved,
        onHand,
        cents,
        cost,
        slips,
        purpose,
    };
}
const refusal = async (work) => {
    try {
        return JSON.stringify(await work);
    }
    catch (error) {
        return String(error.message);
    }
};
exports.refusal = refusal;
