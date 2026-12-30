"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-262 (estimate 387 s)
/**
 * EXT-FIELDS-1: every added field kind on item, location, party, purchase and
 * sales order holds its value while the item is received, reserved, shipped
 * and invoiced; quantities, amounts and reconciliation equal a second tenant
 * that added nothing.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builtin_extension_kinds_js_1 = require("../helpers/builtin-extension-kinds.js");
const builtin_order_journey_js_1 = require("../helpers/builtin-order-journey.js");
const postgres_js_1 = require("../helpers/postgres.js");
async function installExtensions(databaseUrl, tenantSlug) {
    const opened = await (0, composition_root_js_1.openCustomizeService)({ databaseUrl, tenantSlug });
    try {
        // A change set admits at most sixteen members. Keep each currency before its amount.
        const members = builtin_extension_kinds_js_1.builtins.flatMap(builtin_extension_kinds_js_1.extensionPatches);
        for (let start = 0; start < members.length; start += patch_js_1.MAX_CUSTOMIZATION_CHANGE_PATCHES) {
            const patches = members.slice(start, start + patch_js_1.MAX_CUSTOMIZATION_CHANGE_PATCHES);
            const draft = await opened.service.draft({ kind: 'changeSet', patches }, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
        }
    }
    finally {
        await opened.close();
    }
}
async function reconcile(world) {
    const { tenantId, environmentId, principalId } = world.runtime.identity;
    const url = new URL(world.databaseUrl);
    url.username = 'north_star_runtime';
    const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, [
        '--import',
        'tsx',
        'scripts/reconcile-inventory.ts',
        tenantId,
        environmentId,
        principalId,
        agent_world_js_1.COMPANY,
    ], { env: { ...process.env, DATABASE_URL: url.href } }).catch((error) => {
        // The CLI also prints its report on exit 2 (discrepant) or 3 (indeterminate).
        if (error instanceof Error &&
            'stdout' in error &&
            typeof error.stdout === 'string' &&
            error.stdout.trim())
            return { stdout: error.stdout };
        throw error;
    });
    const report = JSON.parse(stdout.trim().split('\n').at(-1));
    // RECONCILE-SHIPMENTS-1 gave shipments an expected effect, so every tenant
    // now reconciles consistent; any finding is extension harm.
    const codes = report.findings
        .map((finding) => finding.code)
        .sort();
    return { outcome: report.outcome, codes };
}
(0, node_test_1.default)('receiving, fulfillment and invoicing preserve all optional scalar extensions and agree with a second tenant on shared tables', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('builtin-kinds', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
            databaseUrl,
            port: 0,
            seedProfile: 'distributor',
        };
        const custom = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            tenantSlug: 'extended',
        });
        try {
            const plain = await (0, composition_root_js_1.startComposedApplication)({
                ...options,
                tenantSlug: 'plain',
            });
            try {
                strict_1.default.notEqual(custom.runtime.identity.tenantId, plain.runtime.identity.tenantId);
                await installExtensions(databaseUrl, 'extended');
                const instant = new Date().toISOString();
                const extended = (0, agent_world_js_1.worldOver)(custom.runtime, String(connection.database), databaseUrl, 'extended');
                const uncustomized = (0, agent_world_js_1.worldOver)(plain.runtime, String(connection.database), databaseUrl, 'plain');
                const observed = await (0, builtin_order_journey_js_1.runOrders)(extended, true, instant);
                const control = await (0, builtin_order_journey_js_1.runOrders)(uncustomized, false, instant);
                strict_1.default.deepEqual(observed, control);
                const reconciled = [];
                for (const world of [extended, uncustomized])
                    reconciled.push(await reconcile(world));
                const { rows } = await pool.query('SELECT (pg_database_size(current_database())/1048576)::int mb');
                console.log(`# database size ${String(rows[0].mb)} MB`);
                await t.test('both tenants reconcile identically and cleanly', () => {
                    strict_1.default.deepEqual(reconciled[0], reconciled[1]);
                    strict_1.default.deepEqual(reconciled[0], {
                        outcome: 'consistent',
                        codes: [],
                    });
                });
            }
            finally {
                await plain.close();
            }
        }
        finally {
            await custom.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
