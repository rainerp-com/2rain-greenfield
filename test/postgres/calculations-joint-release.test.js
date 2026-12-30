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
// postgres-suite: postgres-357 (estimate 151 s)
/**
 * CALCULATIONS-JOINT-1 round 2 on PostgreSQL: a record type with a quantity
 * in one fixed base unit, whose lines have no quantity of their own, passes
 * release verification and is served. Verification saves such a record only
 * after it has arranged the unit (control
 * joint-verification-arranges-fixed-unit).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const calculations_joint_lanes_fixture_js_1 = require("../helpers/calculations-joint-lanes-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('CALCULATIONS-JOINT-1: a type with a fixed-unit quantity and ordinary lines passes release verification', { timeout: 900_000 }, async () => {
    const { authored } = (0, calculations_joint_lanes_fixture_js_1.lanesAuthored)();
    await (0, postgres_js_1.withEphemeralPostgres)('calculations-joint-release', async ({ connection, pool }) => {
        const tenantSlug = 'calculations-joint-release';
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
        const runtime = await (0, customization_fixture_js_1.startRuntime)(`postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`, tenantSlug, { compiledApplication });
        await runtime.close();
        const active = await pool.query(`SELECT 1 FROM platform.active_release_pointers p
             JOIN platform.tenants tn ON tn.id = p.tenant_id
            WHERE tn.slug = $1`, [tenantSlug]);
        strict_1.default.equal(active.rowCount, 1);
    });
});
