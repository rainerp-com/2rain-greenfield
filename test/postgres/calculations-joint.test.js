"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-441 (estimate 182 s)
/**
 * CALCULATIONS-JOINT-1 on PostgreSQL: formulas through links and over line
 * totals (UNIVERSAL-CALCULATIONS-2) together with approved calculations
 * (SANDBOXED-LOGIC-2), on an Order whose record and lines both carry a
 * measured quantity, so every write of either derives twice. After any
 * committed write no stored derived value is stale or wrong. Each case names
 * the check whose removal reds it
 * (test/evidence/CALCULATIONS-JOINT-1.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const calculations_joint_fixture_js_1 = require("../helpers/calculations-joint-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : (value ?? null);
(0, node_test_1.default)('CALCULATIONS-JOINT-1: no stored calculated value is stale or wrong after a write, with both formula reach and approved calculations', { timeout: 900_000 }, async (t) => {
    const { authored, order, line } = (0, calculations_joint_fixture_js_1.jointAuthored)();
    await (0, postgres_js_1.withEphemeralPostgres)('calculations-joint', async ({ connection, pool }) => {
        const tenantSlug = 'calculations-joint';
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored));
        const migrating = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(migrating, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            migrating.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'production');
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
            .normalizedDefinitionBytes, true));
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const invoke = async (operation, input) => {
                const result = await world.invoke(operation, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            const outcomeOf = async (operation, input) => {
                try {
                    return (await world.invoke(operation, input)).outcome;
                }
                catch (error) {
                    return error.code ?? String(error);
                }
            };
            const patchOf = async (entity, recordId, patch) => ({
                recordId,
                expectedRevision: (await world.read(entity, recordId)).revision,
                patch,
            });
            const edit = async (entity, recordId, patch) => invoke(`${entity}_update`, await patchOf(entity, recordId, patch));
            const stored = async (entity, recordId, fields) => {
                const { values } = await world.read(entity, recordId);
                return Object.fromEntries(Object.entries(fields).map(([name, id]) => [
                    name,
                    canonical(values[id]),
                ]));
            };
            const ORDER_FIELDS = {
                discount: (0, calculations_joint_fixture_js_1.of)('linked_discount'),
                total: (0, calculations_joint_fixture_js_1.of)('lines_total'),
                discounted: (0, calculations_joint_fixture_js_1.of)('discounted_total'),
            };
            const u = order.unit;
            // Release verification wrote the types' fixed base unit and archived
            // it, and an archived code stays reserved: restore that unit.
            const { plan } = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenants tn ON tn.id = p.tenant_id
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                   AND blob.artifact_kind = 'projectionChunk'
                WHERE tn.slug = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenantSlug])).rows[0];
            const units = plan.entities.find((entry) => entry.entityId === u.entityId);
            const code = units.columns.find((entry) => entry.canonicalFieldId === u.codeId).physicalName;
            const archived = await pool.query(`SELECT record_id, revision
               FROM north_star_module.${(0, pg_1.escapeIdentifier)(units.physicalTableName)}
              WHERE ${(0, pg_1.escapeIdentifier)(code)} = $1`, [calculations_joint_fixture_js_1.ORDER_UNIT]);
            strict_1.default.equal(archived.rowCount, 1);
            await invoke('custom_measure_restore', {
                recordId: archived.rows[0].record_id,
                expectedRevision: Number(archived.rows[0].revision),
            });
            const client = () => invoke('custom_joint_client_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, calculations_joint_fixture_js_1.cf)('name')]: 'Client',
                    [(0, calculations_joint_fixture_js_1.cf)('discount_percent')]: '10',
                },
            });
            const orderOf = (clientId, values) => invoke('custom_joint_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, calculations_joint_fixture_js_1.of)('name')]: 'Order',
                    [(0, calculations_joint_fixture_js_1.of)('factor')]: '1',
                    [(0, calculations_joint_fixture_js_1.of)('count')]: '1',
                    [(0, calculations_joint_fixture_js_1.of)('grade')]: '1',
                    [order.enteredFieldId]: '500',
                    [order.enteredCodeId]: calculations_joint_fixture_js_1.ORDER_UNIT,
                    ...values,
                },
                relations: { [calculations_joint_fixture_js_1.ORDER_CLIENT]: clientId },
            });
            const lineOf = (orderId, unitPrice) => invoke('custom_joint_order_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, calculations_joint_fixture_js_1.olf)('line_number')]: '1',
                    [(0, calculations_joint_fixture_js_1.olf)('name')]: 'Part',
                    [(0, calculations_joint_fixture_js_1.olf)('unit_price')]: unitPrice,
                    [line.enteredFieldId]: '3',
                    [line.enteredCodeId]: calculations_joint_fixture_js_1.ORDER_UNIT,
                },
                relations: { [calculations_joint_fixture_js_1.ORDER_PARENT]: orderId },
            });
            await t.test('a header save that changes two fields stores the whole new chain on a line with a quantity entry', async () => {
                const id = await orderOf(await client(), {
                    [(0, calculations_joint_fixture_js_1.of)('factor')]: '2',
                    [(0, calculations_joint_fixture_js_1.of)('count')]: '8',
                });
                const lineId = await lineOf(id, '10');
                const LINE = {
                    net: (0, calculations_joint_fixture_js_1.olf)('net_price'),
                    extended: (0, calculations_joint_fixture_js_1.olf)('extended'),
                    charge: (0, calculations_joint_fixture_js_1.olf)('charge'),
                };
                strict_1.default.deepEqual(await stored('custom_joint_order_lines', lineId, LINE), { net: '20', extended: '160', charge: '144' });
                await edit('custom_joint_order', id, {
                    [(0, calculations_joint_fixture_js_1.of)('factor')]: '3',
                    [(0, calculations_joint_fixture_js_1.of)('count')]: '4',
                });
                // Net 10 x 3 = 30; Extended 30 x 4 = 120 (never 20 x 4 = 80);
                // Charge 120 less 10 % = 108.
                strict_1.default.deepEqual(await stored('custom_joint_order_lines', lineId, LINE), { net: '30', extended: '120', charge: '108' }, 'a header save stored a line amount mixing the old price with the new count');
                strict_1.default.deepEqual(await stored('custom_joint_order', id, ORDER_FIELDS), { discount: '10', total: '108', discounted: '97.2' }, 'the stored total is not the total of its lines as written');
            });
            await t.test('a line write refreshes the totals of an order with a quantity and keeps its linked discount, until the order is saved', async () => {
                const clientId = await client();
                const id = await orderOf(clientId, {});
                const lineId = await lineOf(id, '100');
                await edit('custom_joint_client', clientId, {
                    [(0, calculations_joint_fixture_js_1.cf)('discount_percent')]: '20',
                });
                await edit('custom_joint_order_lines', lineId, {
                    [(0, calculations_joint_fixture_js_1.olf)('unit_price')]: '200',
                });
                // The line stays priced at 10 %: 180. The total follows; the
                // discount the lines were priced from stays; 180 less 10 %.
                strict_1.default.deepEqual(await stored('custom_joint_order_lines', lineId, {
                    charge: (0, calculations_joint_fixture_js_1.olf)('charge'),
                }), { charge: '180' });
                strict_1.default.deepEqual(await stored('custom_joint_order', id, ORDER_FIELDS), { discount: '10', total: '180', discounted: '162' }, 'a line write took the new linked discount into an order with a quantity');
                await edit('custom_joint_order', id, { [(0, calculations_joint_fixture_js_1.of)('name')]: 'Saved' });
                strict_1.default.deepEqual(await stored('custom_joint_order_lines', lineId, {
                    charge: (0, calculations_joint_fixture_js_1.olf)('charge'),
                }), { charge: '160' });
                strict_1.default.deepEqual(await stored('custom_joint_order', id, ORDER_FIELDS), { discount: '20', total: '160', discounted: '128' }, 'an order save did not move its lines, total and discount together');
            });
            await t.test('a formula over the lines total and a field a calculation sets keeps the total', async () => {
                const id = await orderOf(await client(), {});
                await lineOf(id, '100');
                const RATED = { rate: (0, calculations_joint_fixture_js_1.of)('rate'), rated: (0, calculations_joint_fixture_js_1.of)('rated_total') };
                strict_1.default.deepEqual(await stored('custom_joint_order', id, RATED), {
                    rate: '2',
                    rated: '180',
                });
                await edit('custom_joint_order', id, { [(0, calculations_joint_fixture_js_1.of)('grade')]: '2' });
                // 90.00 of lines x the new rate 3.
                strict_1.default.deepEqual(await stored('custom_joint_order', id, RATED), { rate: '3', rated: '270' }, 'a formula over a total lost the total when a calculation set its other operand');
            });
            await t.test('a line write whose new total makes a calculation change a value the lines read is refused; nothing is stored', async () => {
                const id = await orderOf(await client(), {});
                const lineId = await lineOf(id, '100');
                const before = await stored('custom_joint_order_lines', lineId, {
                    price: (0, calculations_joint_fixture_js_1.olf)('unit_price'),
                    surcharged: (0, calculations_joint_fixture_js_1.olf)('surcharged'),
                });
                strict_1.default.deepEqual(before, { price: '100', surcharged: '100' });
                // 2000 less 10 % = 1800: the surcharge would become 5.
                strict_1.default.equal(await outcomeOf('custom_joint_order_lines_update', await patchOf('custom_joint_order_lines', lineId, {
                    [(0, calculations_joint_fixture_js_1.olf)('unit_price')]: '2000',
                })), 'MODULE_LOGIC_BLOCK_REFUSED', 'a line write let a calculation change a header value its lines read, and left the lines stale');
                strict_1.default.deepEqual(await stored('custom_joint_order_lines', lineId, {
                    price: (0, calculations_joint_fixture_js_1.olf)('unit_price'),
                    surcharged: (0, calculations_joint_fixture_js_1.olf)('surcharged'),
                }), before);
                strict_1.default.deepEqual(await stored('custom_joint_order', id, {
                    surcharge: (0, calculations_joint_fixture_js_1.of)('surcharge'),
                    total: (0, calculations_joint_fixture_js_1.of)('lines_total'),
                }), { surcharge: '0', total: '90' });
            });
            await t.test('a line write whose new total makes a calculation change the other operand of a linked read is refused; no second linked value is stored', async () => {
                const clientId = await client();
                const id = await orderOf(clientId, {});
                const lineId = await lineOf(id, '100');
                await edit('custom_joint_client', clientId, {
                    [(0, calculations_joint_fixture_js_1.cf)('discount_percent')]: '20',
                });
                // 600 less 10 % = 540: Band would become 2, and Band discount
                // 2 x the client's discount of today beside the stored 10.
                strict_1.default.equal(await outcomeOf('custom_joint_order_lines_update', await patchOf('custom_joint_order_lines', lineId, {
                    [(0, calculations_joint_fixture_js_1.olf)('unit_price')]: '600',
                })), 'MODULE_LOGIC_BLOCK_REFUSED', 'a line write stored a formula from a newer linked value than the order holds');
                strict_1.default.deepEqual(await stored('custom_joint_order', id, {
                    discount: (0, calculations_joint_fixture_js_1.of)('linked_discount'),
                    band: (0, calculations_joint_fixture_js_1.of)('band_discount'),
                    total: (0, calculations_joint_fixture_js_1.of)('lines_total'),
                }), { discount: '10', band: '10', total: '90' });
            });
        }
        finally {
            await runtime.close();
        }
    });
});
