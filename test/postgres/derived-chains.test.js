"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-232 (estimate 74 s)
/**
 * X12-DERIVED-CHAINS on PostgreSQL: a tenant document whose line amount,
 * line allowance and line net each read the one before (stored, in
 * dependency order), whose header subtotal sums the nets, and whose header
 * total adds freight to the subtotal on read. The declaring release is
 * installed, so release verification runs on the chain. Each assertion names
 * the check whose removal reds it (test/evidence/X12-DERIVED-CHAINS.expected-red.json).
 * The chain drafted, approved and activated through Customize is in
 * derived-chains-customize.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_query_gateway_js_2 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
(0, node_test_1.default)('X12 chain: line amount -> allowance -> net -> subtotal -> total, each recomputed once from the new input, and the total withheld with its subtotal', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('derived-chains', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the chained release.
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'derived-chains', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)((0, derived_chains_fixture_js_1.chainAuthored)()),
        }).catch((error) => strict_1.default.fail(`the chained release failed to install: ${String(error.code)} ${error.message}`));
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const created = await world.invoke('custom_rental_contract_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_totals_fixture_js_1.h)('name')]: 'Spring hire',
                    [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                    [derived_chains_fixture_js_1.FREIGHT]: '5',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const header = created.readBack;
            let number = 0;
            const line = async (values) => {
                const result = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: String(++number),
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                        ...Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, line_totals_fixture_js_1.l)(k), v])),
                    },
                    relations: { [line_totals_fixture_js_1.PARENT]: header.recordId },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const get = (local, recordId) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_2.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${line_totals_fixture_js_1.NS}:query.${local}_get`,
                arguments: {
                    recordId,
                    [`${line_totals_fixture_js_1.NS}:parameter.${local}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            }));
            const read = async (local, recordId) => {
                const result = await get(local, recordId);
                strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
                return result.records[0];
            };
            const chainOf = async (recordId) => {
                const values = (await read('custom_rental_contract_lines', recordId)).values;
                return [derived_chains_fixture_js_1.LINE_AMOUNT, derived_chains_fixture_js_1.LINE_DISCOUNT, derived_chains_fixture_js_1.LINE_NET].map((id) => canonical(values[id]));
            };
            const totals = async () => {
                const values = (await read('custom_rental_contract', header.recordId)).values;
                return [
                    canonical(values[derived_chains_fixture_js_1.SUBTOTAL]),
                    canonical(values[derived_chains_fixture_js_1.GRAND_TOTAL]),
                ];
            };
            // Create: 1.5 x 0.33 = 0.495 stores 0.50; 12.5% of the STORED 0.50
            // is 0.0625, stored 0.06; net 0.44 (exact through the chain: 0.43).
            const first = await line({
                days: '1.5',
                daily_rate: '0.33',
                discount: '12.5',
            });
            strict_1.default.deepEqual(await chainOf(first.recordId), ['0.5', '0.06', '0.44'], 'a line create did not derive its chain in dependency order');
            const second = await line({
                days: '2',
                daily_rate: '10',
                discount: '10',
            });
            strict_1.default.deepEqual(await chainOf(second.recordId), ['20', '2', '18']);
            strict_1.default.deepEqual(await totals(), ['18.44', '23.44'], 'the header total did not read the subtotal and freight');
            // A days-only update: every dependent recomputes from the NEW
            // amount, in one UPDATE (one revision bump).
            const updated = await world.invoke('custom_rental_contract_lines_update', {
                recordId: second.recordId,
                expectedRevision: second.revision,
                patch: { [(0, line_totals_fixture_js_1.l)('days')]: '3' },
            });
            strict_1.default.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
            strict_1.default.equal(updated.readBack.revision, second.revision + 1);
            strict_1.default.deepEqual(await chainOf(second.recordId), ['30', '3', '27'], 'an update did not recompute every dependent from the new input');
            // A discount-only update: the amount is unchanged, its dependents move.
            const discounted = await world.invoke('custom_rental_contract_lines_update', {
                recordId: second.recordId,
                expectedRevision: updated.readBack.revision,
                patch: { [(0, line_totals_fixture_js_1.l)('discount')]: '20' },
            });
            strict_1.default.equal(discounted.outcome, 'succeeded');
            strict_1.default.deepEqual(await chainOf(second.recordId), ['30', '6', '24']);
            strict_1.default.deepEqual(await totals(), ['24.44', '29.44']);
            // Freight is a stored input of the header total, read on the get.
            const freight = await world.invoke('custom_rental_contract_update', {
                recordId: header.recordId,
                expectedRevision: header.revision,
                patch: { [derived_chains_fixture_js_1.FREIGHT]: '7.5' },
            });
            strict_1.default.equal(freight.outcome, 'succeeded', JSON.stringify(freight));
            strict_1.default.deepEqual(await totals(), ['24.44', '31.94'], 'the header total did not read the stored freight');
            // Archiving a line moves the subtotal and so the total.
            const archived = await world.invoke('custom_rental_contract_lines_archive', { recordId: first.recordId, expectedRevision: first.revision });
            strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
            strict_1.default.deepEqual(await totals(), ['24', '31.5']);
            // Without the lines' read the subtotal is withheld, and so is the
            // total that reads it; the header is still answered.
            const { tenantId, environmentId } = world.runtime.identity;
            const { permissionId } = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_list`)));
            const removed = await pool.query(`DELETE FROM platform.current_policy_permission_grants
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`, [tenantId, environmentId, permissionId]);
            strict_1.default.ok(removed.rowCount);
            const withheld = await read('custom_rental_contract', header.recordId);
            strict_1.default.equal(withheld.values[(0, line_totals_fixture_js_1.h)('name')], 'Spring hire');
            strict_1.default.ok(!Object.hasOwn(withheld.values, derived_chains_fixture_js_1.SUBTOTAL) &&
                !Object.hasOwn(withheld.values, derived_chains_fixture_js_1.GRAND_TOTAL) &&
                JSON.stringify(withheld.withheldFieldIds) ===
                    JSON.stringify([derived_chains_fixture_js_1.SUBTOTAL, derived_chains_fixture_js_1.GRAND_TOTAL]), `a total over a withheld subtotal was not withheld: ${JSON.stringify(withheld)}`);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
