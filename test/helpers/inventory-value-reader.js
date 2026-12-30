"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.brokenMoments = void 0;
exports.inventoryValueReader = inventoryValueReader;
const strict_1 = __importDefault(require("node:assert/strict"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
/** OWNER-DISTRIBUTION-1: what the Inventory value page states for one item,
 * and the same page after one read (or the company's stock accounting
 * routes) is taken away. Whatever is taken away is put back. */
function inventoryValueReader({ runtime, pool, ns, item, }) {
    const values = async () => {
        const result = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => {
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, ns + 'query.inventory_value_get');
            return runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query.queryId,
                arguments: {
                    recordId: item,
                    includeArchived: false,
                    [query.legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
                },
            });
        });
        return result.records[0].values;
    };
    const shown = async () => {
        const row = await values();
        return ['inventory_value', 'average_cost', 'unvalued_quantity'].map((metric) => row[ns + 'metric.' + metric]);
    };
    const without = async (permission, check) => {
        const { rows } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE permission_id=$1 AND revoked_at IS NULL RETURNING ctid::text AS grant`, [ns + 'permission.' + permission]);
        strict_1.default.ok(rows.length, 'nobody held ' + permission);
        try {
            await check();
        }
        finally {
            await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
          WHERE permission_id=$1 AND ctid=ANY($2::tid[])`, [ns + 'permission.' + permission, rows.map((row) => row.grant)]);
        }
    };
    // Publishing any design leaves the company with no enabled stock action
    // until the owner enables them again. The rows are immutable, so the
    // superuser sets them aside past the trigger.
    const withoutRoutes = async (check) => {
        const aside = async (sql) => {
            const db = await pool.connect();
            try {
                await db.query('BEGIN');
                await db.query("SET LOCAL session_replication_role='replica'");
                await db.query(sql);
                await db.query('COMMIT');
            }
            finally {
                db.release(true);
            }
        };
        await aside(`CREATE TABLE public.routes_aside AS SELECT * FROM platform.stock_document_routes;
      DELETE FROM platform.stock_document_routes`);
        try {
            await check();
        }
        finally {
            await aside(`INSERT INTO platform.stock_document_routes SELECT * FROM public.routes_aside;
        DROP TABLE public.routes_aside`);
        }
    };
    /** What the page says of freight and other charges in the value. */
    const coverage = async () => String((await values())[ns + 'metric.landed_cost_coverage']);
    return { coverage, shown, without, withoutRoutes };
}
/** MAKE-STOCK-1: the moments of an item's book, in the order every reader
 * takes, without goods and with a value, or below zero. One of them locks the
 * item for good; there is never any. */
const brokenMoments = async (pool, item) => (await pool.query(`SELECT units::text, minor::text FROM (
         SELECT sum(q) OVER o AS units, sum(v) OVER o AS minor FROM (
           SELECT m.effective_at AS k1,m.recorded_at AS k2,'documentStock' AS k3,m.transaction_id AS k4,m.quantity_delta AS q,k.minor_delta AS v
             FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1
           UNION ALL SELECT s.effective_at,s.recorded_at,'stockCost',s.addition_id,0,s.stocked_minor FROM platform.stock_cost_shares s WHERE s.item_id=$1) x
         WINDOW o AS (ORDER BY k1,k2,k3 COLLATE "C",k4)) y
       WHERE units<0 OR minor<0 OR (units=0 AND minor<>0)`, [item])).rows;
exports.brokenMoments = brokenMoments;
