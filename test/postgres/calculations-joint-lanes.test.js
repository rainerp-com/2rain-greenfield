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
// postgres-suite: postgres-323 (estimate 129 s)
/**
 * CALCULATIONS-JOINT-1 round 2 on PostgreSQL: a totals refresh keeps every
 * linked value of its record, also one no line reads and also when a
 * calculation sets the record's entered quantity; and a priced line whose
 * percent a calculation sets is priced from it or refused. Each case names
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
const calculations_joint_lanes_fixture_js_1 = require("../helpers/calculations-joint-lanes-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : (value ?? null);
(0, node_test_1.default)('CALCULATIONS-JOINT-1: a totals refresh keeps linked values and a priced line follows its calculation', { timeout: 900_000 }, async (t) => {
    const { authored, job, kit } = (0, calculations_joint_lanes_fixture_js_1.lanesAuthored)();
    await (0, postgres_js_1.withEphemeralPostgres)('calculations-joint-lanes', async ({ connection, pool }) => {
        const tenantSlug = 'calculations-joint-lanes';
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
            const u = job.unit;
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
              WHERE ${(0, pg_1.escapeIdentifier)(code)} = $1`, [calculations_joint_lanes_fixture_js_1.LANE_UNIT]);
            strict_1.default.equal(archived.rowCount, 1);
            await invoke('custom_measure_restore', {
                recordId: archived.rows[0].record_id,
                expectedRevision: Number(archived.rows[0].revision),
            });
            const client = () => invoke('custom_joint_client_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, calculations_joint_lanes_fixture_js_1.clientField)('name')]: 'Client',
                    [(0, calculations_joint_lanes_fixture_js_1.clientField)('discount_percent')]: '10',
                },
            });
            const recordOf = (type, clientId) => invoke(`custom_${type}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)(type, 'name')]: 'Record',
                    [(type === 'joint_job' ? job : kit).enteredFieldId]: '1',
                    [(type === 'joint_job' ? job : kit).enteredCodeId]: calculations_joint_lanes_fixture_js_1.LANE_UNIT,
                },
                relations: { [(0, calculations_joint_lanes_fixture_js_1.laneClient)(type)]: clientId },
            });
            const lineValues = (type, recordId, values) => ({
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)(`${type}_lines`, 'line_number')]: '1',
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)(`${type}_lines`, 'name')]: 'Part',
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)(`${type}_lines`, 'count')]: '1',
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)(`${type}_lines`, 'unit_price')]: '100',
                    ...(type === 'joint_job'
                        ? { [(0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job_lines', 'tier')]: '1' }
                        : {}),
                    ...values,
                },
                relations: { [(0, calculations_joint_lanes_fixture_js_1.laneParent)(type)]: recordId },
            });
            const price = (type) => (0, calculations_joint_lanes_fixture_js_1.laneField)(`${type}_lines`, 'unit_price');
            const JOB = {
                percent: (0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job', 'linked_percent'),
                total: (0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job', 'lines_total'),
                pieces: job.enteredFieldId,
                stones: job.fieldId,
            };
            const KIT = {
                linked: (0, calculations_joint_lanes_fixture_js_1.laneField)('joint_kit', 'linked_pieces'),
                total: (0, calculations_joint_lanes_fixture_js_1.laneField)('joint_kit', 'lines_total'),
                stones: kit.fieldId,
            };
            await t.test('a line write keeps a linked value no line reads; only a save of the record reads it again', async () => {
                const clientId = await client();
                const id = await recordOf('joint_job', clientId);
                const lineId = await invoke('custom_joint_job_lines_create', lineValues('joint_job', id, {}));
                strict_1.default.deepEqual(await stored('custom_joint_job', id, JOB), {
                    percent: '10',
                    total: '100',
                    pieces: '1',
                    stones: '1',
                });
                await edit('custom_joint_client', clientId, {
                    [(0, calculations_joint_lanes_fixture_js_1.clientField)('discount_percent')]: '20',
                });
                await edit('custom_joint_job_lines', lineId, {
                    [price('joint_job')]: '200',
                });
                strict_1.default.deepEqual(await stored('custom_joint_job', id, JOB), { percent: '10', total: '200', pieces: '1', stones: '1' }, 'a line write read the linked record again for a value no line reads');
                await edit('custom_joint_job', id, {
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job', 'name')]: 'Saved',
                });
                strict_1.default.deepEqual(await stored('custom_joint_job', id, JOB), {
                    percent: '20',
                    total: '200',
                    pieces: '1',
                    stones: '1',
                });
            });
            await t.test('a line write whose new total makes a calculation set the entered quantity converts it and keeps the linked value', async () => {
                const clientId = await client();
                const id = await recordOf('joint_job', clientId);
                const lineId = await invoke('custom_joint_job_lines_create', lineValues('joint_job', id, {}));
                await edit('custom_joint_client', clientId, {
                    [(0, calculations_joint_lanes_fixture_js_1.clientField)('discount_percent')]: '20',
                });
                await edit('custom_joint_job_lines', lineId, {
                    [price('joint_job')]: '2000',
                });
                strict_1.default.deepEqual(await stored('custom_joint_job', id, JOB), { percent: '10', total: '2000', pieces: '2', stones: '2' }, 'a line write read the linked record again when a calculation set the entered quantity');
            });
            await t.test('a line write whose new total makes a calculation set a quantity a linked read is calculated with is refused; nothing is stored', async () => {
                const clientId = await client();
                const id = await recordOf('joint_kit', clientId);
                const lineId = await invoke('custom_joint_kit_lines_create', lineValues('joint_kit', id, {}));
                const before = { linked: '11', total: '100', stones: '1' };
                strict_1.default.deepEqual(await stored('custom_joint_kit', id, KIT), before);
                await edit('custom_joint_client', clientId, {
                    [(0, calculations_joint_lanes_fixture_js_1.clientField)('discount_percent')]: '20',
                });
                strict_1.default.equal(await outcomeOf('custom_joint_kit_lines_update', await patchOf('custom_joint_kit_lines', lineId, {
                    [price('joint_kit')]: '2000',
                })), 'MODULE_LOGIC_BLOCK_REFUSED', 'a line write stored a formula of the entered quantity from a newer linked value than the record was saved with');
                strict_1.default.deepEqual(await stored('custom_joint_kit', id, KIT), before);
            });
            await t.test('a priced line whose percent off a calculation sets is priced from it, and refused by name when the percent gives no price', async () => {
                const id = await recordOf('joint_job', await client());
                const LINE = {
                    percent: (0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job_lines', 'percent_off'),
                    amount: (0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job_lines', 'amount'),
                };
                const priced = (tier) => ({
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job_lines', 'tier')]: tier,
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job_lines', 'list_price')]: '80',
                });
                const lineId = await invoke('custom_joint_job_lines_create', lineValues('joint_job', id, priced('1')));
                strict_1.default.deepEqual(await stored('custom_joint_job_lines', lineId, LINE), { percent: '0', amount: '80' });
                const tier = (value) => patchOf('custom_joint_job_lines', lineId, {
                    [(0, calculations_joint_lanes_fixture_js_1.laneField)('joint_job_lines', 'tier')]: value,
                });
                await invoke('custom_joint_job_lines_update', await tier('2'));
                strict_1.default.deepEqual(await stored('custom_joint_job_lines', lineId, LINE), { percent: '50', amount: '40' }, 'a priced line kept its old amount after a calculation set its percent off');
                strict_1.default.equal(await outcomeOf('custom_joint_job_lines_update', await tier('3')), 'MODULE_DERIVED_PRICING_INVALID', 'a percent off over 100 set by a calculation stored a line with no amount');
                strict_1.default.deepEqual(await stored('custom_joint_job_lines', lineId, LINE), { percent: '50', amount: '40' });
            });
        }
        finally {
            await runtime.close();
        }
    });
});
