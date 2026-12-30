"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BEN = void 0;
exports.technicianOf = technicianOf;
/**
 * READ-SCOPE-1, part 3: Ben as a technician of a company set up through
 * Customize, who may read everything but what an item costs.
 */
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const item_cost_people_js_1 = require("./item-cost-people.js");
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
const N = 'northstar.app:';
exports.BEN = 'buyer';
async function technicianOf(w) {
    const run = (actor, body) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body);
    const at = await run(exports.BEN, async (view) => {
        const { tenantId, environmentId, principalId } = view;
        return { tenantId, environmentId, principalId };
    });
    const give = await (0, item_cost_people_js_1.rolesOf)(w.pool, at, at.principalId);
    /** Ben is a technician in these companies, and has no cost right. */
    const technician = async (company = null, 
    /** One more role, with this right alone. */
    also, 
    /** What the role lacks beside the cost right. */
    without = []) => {
        await give({ company, without: ['vendor_bill_read', ...without] }, ...(also ? [{ company, only: [also] }] : []));
        await w.pool.query(`UPDATE platform.current_policy_roles r
          SET role_key = 'staff-business:technician:' || r.role_id::text
         FROM platform.current_policy_memberships m
        WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
          AND (r.tenant_id, r.environment_id) = ($1, $2)
          AND m.principal_id = $3 AND m.revoked_at IS NULL
          AND (SELECT count(*) FROM platform.current_policy_permission_grants g
                WHERE g.role_id = r.role_id) > 1`, [at.tenantId, at.environmentId, at.principalId]);
    };
    const ship = async (name, draft) => {
        await w.ship([{ name, draft: () => draft }]);
        await technician();
    };
    const ask = (query, args) => run(exports.BEN, (view) => w.app.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${N}query.${query}`,
        arguments: args,
    }));
    const read = async (type, recordId) => (await ask(`${type}_get`, {
        recordId,
        ...(type === 'item'
            ? {}
            : {
                [`${N}parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }),
    })).records[0];
    const list = (more) => ask(`${starting_values_fixture_js_1.PARTS}_list`, {
        [`${N}parameter.${starting_values_fixture_js_1.PARTS}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        includeArchived: false,
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...more,
        },
    });
    return { give, technician, ship, read, list };
}
