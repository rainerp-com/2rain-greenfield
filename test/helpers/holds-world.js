"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutSales = void 0;
exports.checkStock = checkStock;
exports.rebuildHolds = rebuildHolds;
exports.holdRows = holdRows;
/**
 * HOLDS-HOME-1: reads the tests of the holds share. What the database holds is
 * read as its owner; the check and the rebuild run as the processes that run
 * them for a business.
 */
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const design_in_use_js_1 = require("./design-in-use.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/** The shipped application: it has no built-in orders, and keeps the holds. */
exports.withoutSales = design_in_use_js_1.shippedApplication;
/** The stock check, as an operator runs it for one company. */
async function checkStock(w, connection) {
    const { tenantId, environmentId, principalId } = w.runtime.identity;
    const url = `postgresql://north_star_runtime@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, [
        '--import',
        'tsx',
        'scripts/reconcile-inventory.ts',
        tenantId,
        environmentId,
        principalId,
        agent_world_js_1.COMPANY,
    ], { env: { ...process.env, DATABASE_URL: url } }).catch((error) => {
        // It prints its report on exit 2 (discrepant) or 3 (indeterminate) too.
        const printed = error.stdout;
        if (printed?.trim())
            return { stdout: printed };
        throw error;
    });
    return JSON.parse(stdout.trim().split('\n').at(-1));
}
/** The rebuild of what is left of each hold; how many facts it wrote. */
async function rebuildHolds(w, connection) {
    const as = (user) => new pg_1.default.Pool({ ...connection, user, max: 2 });
    const pools = [
        as('north_star_module_materializer'),
        as('north_star_module_runtime'),
    ];
    try {
        return await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(...pools).rebuildFulfillmentProjections(await new request_context_js_1.AuthenticatedRequestEntryAdapter(() => Promise.resolve(w.runtime.identity)).enter({}));
    }
    finally {
        await Promise.all(pools.map((pool) => pool.end()));
    }
}
/** Every hold ever made for a line, with its state and what is left of it. */
async function holdRows(w, pool, line) {
    const hold = w.table((0, part_for_record_designs_js_1.entity)('reservation'));
    const balance = w.table((0, part_for_record_designs_js_1.entity)('reservation_balance'));
    const column = (name) => hold.column((0, part_for_record_designs_js_1.field)(`reservation_${name}`));
    const { rows } = await pool.query(`SELECT h.record_id::text AS id,
            replace(h.${column('state')}, $2, '') AS state,
            trim_scale(h.${column('quantity')})::text AS quantity,
            trim_scale(b.${balance.column((0, part_for_record_designs_js_1.field)('reservation_balance_remaining_quantity'))})::text AS left
       FROM ${hold.name} h JOIN ${balance.name} b
         ON b.${balance.link(`${part_for_record_designs_js_1.ns}relation.reservation_balance_reservation`)} = h.record_id
      WHERE h.${column('held_for_line')} = $1
      ORDER BY 2, 3`, [line, `${part_for_record_designs_js_1.ns}option.reservation_state_`]);
    return rows;
}
