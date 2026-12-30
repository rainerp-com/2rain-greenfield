"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-407 (estimate 175 s)
/**
 * GENERATE-POOL-1: two people approve a change at one moment. The first holds
 * the release lock on one admin connection, the second waits for that lock on
 * the other. Everything the first still has to ask is asked on the connection
 * it holds: the pool has none left to give, and the second gives its own back
 * only after the first is done.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('two approvals at one moment both finish', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('approve-together', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'approve-together',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const draft = await opened.service.draft({
                fields: [{ label: 'Name', required: true, type: 'text' }],
                kind: 'addRecordType',
                label: 'Vehicle',
            }, 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            const approved = await (0, pool_of_one_js_1.pressedTogether)('Approving a change', () => [1, 2].map(() => opened.service.approve(draft.patchId).then(() => 'approved', (error) => `${error.name} ${error.message}`)), { login: String(connection.user), limit: 120_000 });
            strict_1.default.equal(approved[0], 'approved');
            strict_1.default.ok(approved[1] === 'approved' ||
                approved[1].startsWith('CustomizationServiceRefusal'), approved[1]);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
