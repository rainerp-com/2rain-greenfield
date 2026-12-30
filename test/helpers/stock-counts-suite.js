"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.countLinesOf = exports.commandDenied = exports.moduleRefusal = exports.refusal = exports.kind = exports.state = exports.lineField = exports.countField = exports.VANCOUVER_WAREHOUSE = exports.ns = void 0;
exports.canonical = canonical;
exports.storage = storage;
exports.listed = listed;
exports.counts = counts;
exports.buyerPolicy = buyerPolicy;
// RUN-FASTER-1: what the two stock count test files share, moved unchanged from
// test/postgres/inventory-stock-counts.test.ts when it was split by files.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const governed_storage_target_js_1 = require("./governed-storage-target.js");
exports.ns = 'northstar.app';
/**
 * The demo seed's Vancouver warehouse: a second location, holding nothing
 * until the test finds stock there.
 */
exports.VANCOUVER_WAREHOUSE = '71000000-0000-4000-8000-000000000023';
const countField = (local) => `${exports.ns}:field.stock_count_${local}`;
exports.countField = countField;
const lineField = (local) => `${exports.ns}:field.stock_count_line_${local}`;
exports.lineField = lineField;
const state = (local) => `${exports.ns}:option.stock_count_state_${local}`;
exports.state = state;
const kind = (local) => `${exports.ns}:option.stock_count_kind_${local}`;
exports.kind = kind;
const refusal = (code, message) => (error) => {
    strict_1.default.ok(error instanceof inventory_posting_error_js_1.InventoryPostingError, `expected ${code}, got ${String(error)}`);
    strict_1.default.equal(error.code, code);
    if (message)
        strict_1.default.match(error.message, message);
    return true;
};
exports.refusal = refusal;
const moduleRefusal = (code) => (error) => {
    strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError, `expected ${code}, got ${String(error)}`);
    strict_1.default.equal(error.code, code);
    return true;
};
exports.moduleRefusal = moduleRefusal;
const commandDenied = (action) => (error) => error instanceof semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError &&
    error.operationId === `${exports.ns}:operation.stock_count_${action}`;
exports.commandDenied = commandDenied;
/** A stored exact decimal as a person reads it: `-2`, not `-2.000…`. */
function canonical(value) {
    const text = String(value);
    return /^-?\d+\.\d+$/u.test(text)
        ? text.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1')
        : text;
}
/**
 * Independent facts, read from PostgreSQL directly: on-hand of an item at a
 * location, a count's state and lines, the movements naming a source, and
 * the companion transactions the kernel writes.
 */
async function storage(fixture, companyId = fixture.scope) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${exports.ns}:entity.${local}`);
    const column = (local, name) => (0, fulfillment_js_1.fulfillmentColumn)(entity(local), name);
    const scope = [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
        companyId,
    ];
    const balance = entity('posted_stock_balance');
    const onHand = async (location) => new Map((await fixture.pool.query(`SELECT ${column('posted_stock_balance', 'posted_stock_balance_item_id')} AS item,
                  ${column('posted_stock_balance', 'posted_stock_balance_posted_quantity')}::text AS quantity
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(balance)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${balance.legalEntity.column} = $3
              AND ${column('posted_stock_balance', 'posted_stock_balance_location_id')} = $4
              AND ${balance.archive.archivedAtColumn} IS NULL`, [...scope, location])).rows.map((row) => [row.item, canonical(row.quantity)]));
    const count = entity('stock_count');
    const stored = async (recordId) => (await fixture.pool.query(`SELECT ${count.optimisticRevision.column}::integer AS revision,
                ${column('stock_count', 'stock_count_state')} AS state,
                ${column('stock_count', 'stock_count_number')} AS number,
                to_char(${column('stock_count', 'stock_count_counted_at')} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "countedAt"
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(count)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${count.legalEntity.column} = $3
            AND ${count.recordIdentity.column} = $4`, [...scope, recordId])).rows[0];
    const line = entity('stock_count_line');
    const session = target.relations.find((value) => value.relationId === `${exports.ns}:relation.stock_count_line_session`).relationColumn.physicalName;
    const lines = async (recordId) => (await fixture.pool.query(`SELECT ${line.recordIdentity.column}::text AS "recordId",
                ${line.optimisticRevision.column}::integer AS revision,
                ${column('stock_count_line', 'stock_count_line_line_number')}::text AS line,
                ${column('stock_count_line', 'stock_count_line_item_id')} AS item,
                ${column('stock_count_line', 'stock_count_line_physical_quantity')}::text AS physical,
                ${column('stock_count_line', 'stock_count_line_expected_quantity')}::text AS expected,
                ${column('stock_count_line', 'stock_count_line_counted_quantity')}::text AS counted,
                ${column('stock_count_line', 'stock_count_line_variance_quantity')}::text AS variance,
                ${column('stock_count_line', 'stock_count_line_reversal_of_movement_id')} AS reversal
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(line)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${line.legalEntity.column} = $3
            AND ${session} = $4
            AND ${line.archive.archivedAtColumn} IS NULL
          ORDER BY ${column('stock_count_line', 'stock_count_line_line_number')}`, [...scope, recordId])).rows.map((row) => ({
        ...row,
        physical: row.physical === null ? null : canonical(row.physical),
        expected: canonical(row.expected),
        counted: canonical(row.counted),
        variance: canonical(row.variance),
    }));
    const movement = entity('inventory_movement');
    const movements = async (source) => (await fixture.pool.query(`SELECT ${movement.recordIdentity.column}::text AS "movementId",
                ${column('inventory_movement', 'inventory_movement_item_id')} AS item,
                ${column('inventory_movement', 'inventory_movement_location_id')} AS location,
                ${column('inventory_movement', 'inventory_movement_quantity_delta')}::text AS delta,
                ${column('inventory_movement', 'inventory_movement_posting_role')} AS role
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${movement.legalEntity.column} = $3
            AND ${column('inventory_movement', 'inventory_movement_source_id')} = $4
          ORDER BY ${column('inventory_movement', 'inventory_movement_source_line')}`, [...scope, source])).rows.map((row) => ({
        ...row,
        delta: canonical(row.delta),
        role: row.role.split(':option.inventory_posting_role_')[1],
    }));
    const transaction = entity('inventory_transaction');
    const companions = async () => (await fixture.pool.query(`SELECT ${transaction.recordIdentity.column}::text AS "recordId",
                ${column('inventory_transaction', 'inventory_transaction_number')} AS number
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(transaction)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${transaction.legalEntity.column} = $3
            AND ${column('inventory_transaction', 'inventory_transaction_number')} LIKE 'SC-%'`, scope)).rows;
    return { companions, lines, movements, onHand, stored };
}
/** One page of a declared list query, in the fixture's company. */
async function listed(fixture, query, extra = {}, companyId = fixture.scope) {
    return fixture.app.runtime.entry.run({ headers: {} }, (view) => fixture.app.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${exports.ns}:query.${query}`,
        arguments: {
            includeArchived: false,
            [`${exports.ns}:parameter.${query}_legal_entity_scope`]: companyId,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                relationLabels: [],
                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                ...extra,
            },
        },
    }));
}
/**
 * The count as the editor and the record page drive it: the header with the
 * values its first save writes, each command on the posting route, each line
 * written as the editor writes one.
 */
function counts(fixture, companyId = fixture.scope) {
    const create = async (location, options = {}) => fixture.create('stock_count', {
        kind: (0, exports.kind)(options.kind ?? 'initial'),
        state: (0, exports.state)(options.state ?? 'draft'),
        location_id: location,
        counted_at: new Date().toISOString(),
        reason_code: 'PHYSICAL_COUNT',
        reason_narrative: options.narrative ?? 'Cycle count by the stock count test',
        count_type: `${exports.ns}:option.stock_count_count_type_${options.type ?? 'cycle'}`,
        counting_mode: `${exports.ns}:option.stock_count_counting_mode_${options.mode ?? 'open'}`,
    }, options.supersedes ? { supersedes: options.supersedes } : {}, true, (0, node_crypto_1.randomUUID)(), companyId);
    const command = (action, recordId, expectedRevision, key = (0, node_crypto_1.randomUUID)()) => fixture.invoke(`stock_count_${action}`, { recordId, expectedRevision }, key);
    const enter = (line, physical) => fixture.invoke('stock_count_line_update', {
        recordId: String(line.recordId),
        expectedRevision: Number(line.revision),
        patch: { [(0, exports.lineField)('physical_quantity')]: physical },
    });
    const found = (count, item, lineNumber, physical) => fixture.create('stock_count_line', {
        line_number: lineNumber,
        item_id: item,
        unit_id: 'EA',
        physical_quantity: physical,
        // The editor's line create values: Review replaces all three.
        expected_quantity: '0',
        counted_quantity: '0',
        variance_quantity: '0',
    }, { session: count }, true, (0, node_crypto_1.randomUUID)(), companyId);
    return { command, create, enter, found };
}
async function buyerPolicy(fixture) {
    const { tenantId, environmentId, principalId } = fixture.app.runtime.identity;
    const [buyer] = (await fixture.pool.query(`SELECT role_id FROM platform.current_policy_roles
      WHERE tenant_id = $1 AND environment_id = $2 AND role_key = 'local-demo-full-release'`, [tenantId, environmentId])).rows;
    strict_1.default.ok(buyer);
    const role = [tenantId, environmentId, buyer.role_id];
    return {
        scope: (companyId) => fixture.pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $5
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3 AND principal_id = $4`, [...role, principalId, companyId]),
        only: (permissions) => fixture.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3
          AND permission_id <> ALL($4::text[])`, [...role, permissions]),
        revoke: (action, revoked) => fixture.pool.query(`UPDATE platform.current_policy_permission_grants
          SET revoked_at = CASE WHEN $5 THEN clock_timestamp() ELSE NULL END
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3 AND permission_id = $4`, [...role, `${exports.ns}:permission.stock_count_${action}`, revoked]),
    };
}
const countLinesOf = (recordId) => ({
    parentScope: {
        relationId: `${exports.ns}:relation.stock_count_line_session`,
        recordId,
    },
});
exports.countLinesOf = countLinesOf;
