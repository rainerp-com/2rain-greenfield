"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STANDARD_COST = exports.centsOf = exports.recordOf = exports.press = exports.review = exports.PEOPLE = void 0;
exports.deliver = deliver;
exports.valueOf = valueOf;
exports.roleOf = roleOf;
exports.costsToldTo = costsToldTo;
/**
 * COST-HOME-1: a business without the built-in purchase and sales orders, with
 * two of an owner's own record types that bring goods in at a cost, and a
 * person who holds everything the owner does but the rights left out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const cost_home_designs_js_1 = require("./cost-home-designs.js");
/** One delivery with one line, ordered and received. */
async function deliver(w, line, at) {
    const order = await w.world.create(cost_home_designs_js_1.PURCHASE, { name: 'Purchase' }, { supplier: w.supplier, location: w.main });
    const { recordId: origin } = await w.world.create(`${cost_home_designs_js_1.PURCHASE}_lines`, {
        line_number: '1',
        description: 'Entry',
        requested: line.quantity,
        unit: 'EA',
    }, { parent: order.recordId, product: line.item });
    await w.move(cost_home_designs_js_1.PURCHASE, order.recordId, 'open');
    const { recordId } = await w.world.create(cost_home_designs_js_1.DELIVERY, { name: 'Delivery', currency: 'CAD', received_at: at }, { source: order.recordId, location: w.main });
    await w.world.create(`${cost_home_designs_js_1.DELIVERY}_lines`, {
        line_number: '1',
        description: 'Entry',
        arrived: line.quantity,
        unit: 'EA',
        unit_cost: line.cost,
    }, {
        parent: recordId,
        product: line.item,
        origin,
        stock_location: w.main,
    });
    await w.move(cost_home_designs_js_1.DELIVERY, recordId, 'mark_ready');
    const done = await w.post(`${part_for_record_designs_js_1.ns}operation.${cost_home_designs_js_1.DELIVERY}_action_receive_stock`, recordId);
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
}
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
exports.PEOPLE = { BUYER, MANAGER };
/** What the value page answers a person for one item, or the refusal. */
async function valueOf(runtime, who, item, kind = 'get') {
    try {
        const result = await runtime.entry.run(who, (view) => {
            const queryId = `${part_for_record_designs_js_1.ns}query.inventory_value_${kind}`;
            const { operand } = (0, semantic_query_gateway_js_1.registeredQueryFromPinnedView)(view, queryId).legalEntityScope;
            return runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    includeArchived: false,
                    [operand.parameterId]: agent_world_js_1.COMPANY,
                    ...(kind === 'get'
                        ? { recordId: item }
                        : {
                            list: {
                                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                                cursor: null,
                                matchMode: 'substring',
                                pageSize: 100,
                                search: '',
                                sort: [],
                                relationLabels: [],
                            },
                        }),
                },
            });
        });
        const row = result.records.find(({ recordId }) => recordId === item);
        return Object.fromEntries(Object.entries(row.values)
            .filter(([key]) => key.includes(':metric.'))
            .map(([key, value]) => [key.split(':metric.')[1], value]));
    }
    catch (error) {
        return `${error.name}: ${error.message}`;
    }
}
/** The buyer with exactly one role: the manager's grants less `without`. */
async function roleOf(w, pool) {
    const { tenantId: t, environmentId: e } = w.runtime.identity;
    const id = (who) => w.runtime.entry.run(who, (view) => Promise.resolve(view.principalId));
    const [person, boss] = [await id(BUYER), await id(MANAGER)];
    const { rows: all } = await pool.query(`SELECT DISTINCT g.permission_id AS p, g.resource_id AS r
       FROM platform.current_policy_memberships m
       JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [t, e, boss]);
    return async (without, more = [], 
    /** Null: in every company, as the value page asks for the item. */
    company = null) => {
        const cut = new Set(without.map((local) => `${part_for_record_designs_js_1.ns}permission.${local}`));
        for (const id of cut)
            strict_1.default.ok(all.some(({ p }) => p === id), `the owner does not hold ${id}`);
        await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [t, e, person]);
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [t, e, role, `cost-home-${role}`]);
        const grants = [
            // Nor the books, where every cost stands.
            ...all
                .filter(({ p }) => !cut.has(p) &&
                !p.startsWith('northstar.ledger:') &&
                !p.includes('bookkeeping'))
                .map(({ p, r }) => [p, r]),
            ...more,
        ];
        await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, p, r FROM unnest($4::text[], $5::text[]) x(p, r)`, [t, e, role, grants.map(([p]) => p), grants.map(([, r]) => r)]);
        await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [t, e, person, role, company]);
    };
}
const review = ({ runtime }, who, operationId, record) => runtime.entry.run(who, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, record, agent_world_js_1.COMPANY));
exports.review = review;
const press = ({ runtime }, who, operationId, reviewed) => runtime.entry.run(who, (view) => runtime.operationGateway.invoke(view, {
    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input: reviewed.review.input,
    confirmationGrant: reviewed.grant,
    idempotencyKey: (0, node_crypto_1.randomUUID)(),
}, runtime.operationMediation.issueInvocation(view, 'UI')));
exports.press = press;
/** One record by its plain get, as this person reads it. */
const recordOf = ({ runtime }, who, type, recordId) => runtime.entry.run(who, async (view) => {
    const queryId = `${part_for_record_designs_js_1.ns}query.${type}_get`;
    const scope = (0, semantic_query_gateway_js_1.registeredQueryFromPinnedView)(view, queryId)?.legalEntityScope;
    const { records } = await runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
            recordId,
            ...(scope && { [scope.operand.parameterId]: agent_world_js_1.COMPANY }),
        },
    });
    return records[0];
});
exports.recordOf = recordOf;
/** The cents one posted document moved, as stored. */
const centsOf = async (pool, record) => (await pool.query(`SELECT sum(k.minor_delta)::text AS minor FROM platform.inventory_movement_facts m
         JOIN platform.inventory_cost_components k USING (tenant_id, environment_id, company_id, movement_id)
        WHERE m.source_record_id = $1`, [record])).rows[0].minor;
exports.centsOf = centsOf;
exports.STANDARD_COST = (0, part_for_record_designs_js_1.field)('item_standard_cost_cad');
/**
 * COST-HIDDEN-1's rule as this person: what the database answers for items'
 * costs (freight, finished goods, the plan) and for a count's or an opening
 * stock's amounts, and whether the item shows its standard cost.
 */
async function costsToldTo(w, pool, who, item) {
    const view = await w.runtime.entry.run(who, (v) => Promise.resolve(v));
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        for (const [name, value] of [
            ['tenant_id', view.tenantId],
            ['environment_id', view.environmentId],
            ['principal_id', view.principalId],
        ])
            await client.query('SELECT set_config($1, $2, true)', [
                `north_star.${name}`,
                value,
            ]);
        const { rows } = await client.query(`SELECT north_star_internal.stock_cost_right($1, $2) AS costs,
              north_star_internal.stock_difference_costs_read($1, $2) AS counts`, [agent_world_js_1.COMPANY, view.release.releaseId]);
        return {
            ...rows[0],
            standard: exports.STANDARD_COST in (await (0, exports.recordOf)(w, who, 'item', item)).values,
        };
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
