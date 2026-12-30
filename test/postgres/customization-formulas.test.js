"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-419 (estimate 130 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('a guarded location reads its declared parent under current policy and refuses a literal-only reader', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-relation-guard', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-relation-guard',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const fieldId = 'northstar.app:field.location_name';
            const relationId = 'northstar.app:relation.location_parent';
            const parentId = (0, node_crypto_1.randomUUID)();
            const create = (code, name, recordId = (0, node_crypto_1.randomUUID)(), inside) => world.invoke('location_create', {
                recordId,
                relations: inside ? { [relationId]: inside } : {},
                values: {
                    [fieldId]: name,
                    'northstar.app:field.location_code': code,
                    'northstar.app:field.location_type': 'northstar.app:option.store',
                },
            }, { actor: 'buyer' });
            const parentName = 'Highland warehouse';
            strict_1.default.equal((await create('PARENT-GUARD', parentName, parentId)).outcome, 'succeeded');
            const target = (await opened.service.targets()).validationTargets?.find(({ entityId }) => entityId === 'northstar.app:entity.location');
            strict_1.default.ok(target);
            const message = 'Use a different name from the parent location.';
            const patch = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
                fieldId,
                otherFieldId: fieldId,
                relationId,
                operator: 'notEqual',
                message,
            });
            const draft = await opened.service.draft(patch, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('87e7444cdd7b12c7980164129574bfbbed45a4ed', async (run) => {
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(draft.patchId);
                const refused = await read();
                strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refused.message ?? '', /operation-catalog requires version 4/u);
            });
            await strict_1.default.rejects(() => create('DUPLICATE-GUARD', parentName, (0, node_crypto_1.randomUUID)(), parentId), {
                code: 'MODULE_VALIDATION_REFUSED',
                message,
            });
            strict_1.default.equal((await create('MATCH-GUARD', 'Highland bin', (0, node_crypto_1.randomUUID)(), parentId)).outcome, 'succeeded');
            strict_1.default.equal((await create('ABSENT-GUARD', parentName)).outcome, 'succeeded');
            const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2
              AND permission_id = $3 AND revoked_at IS NULL`, [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
                'northstar.app:permission.location_read',
            ]);
            strict_1.default.ok(revoked.rowCount);
            await strict_1.default.rejects(() => create('PRIVATE-GUARD', 'Highland annex', (0, node_crypto_1.randomUUID)(), parentId), {
                code: 'MODULE_VALIDATION_OPERAND_UNREADABLE',
            });
            await opened.service.rollback();
            strict_1.default.equal((await create('ROLLBACK-GUARD', parentName, (0, node_crypto_1.randomUUID)(), parentId))
                .outcome, 'succeeded');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
