"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-646 (estimate 290 s)
/**
 * ROLLBACK-DRIFT-1 on PostgreSQL, through the Customize service a person uses:
 * the two cases BATCH-251 found. A text field goes live, the owner presses
 * "Roll back the latest change" and adds a text field with another label; a
 * rate plan that drafts invoices is bound, rolled back, and a field is added.
 * Both were refused CATALOG_DRIFT.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("../helpers/postgres.js");
const example = JSON.parse((0, node_fs_1.readFileSync)('apps/api/scripts/examples/service-billing.json', 'utf8'));
const bindPlan = example.patches.at(-1);
const textField = (label) => ({
    kind: 'addField',
    entity: 'northstar.app:entity.custom_service_order',
    field: { label, type: 'text' },
});
(0, node_test_1.default)('ROLLBACK-DRIFT-1: after Roll back the next change goes live, for a text field and for a rate plan', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-after-roll-back', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-after-roll-back',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const { service } = opened;
        try {
            const ship = async (change, refused) => {
                const drafted = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const activated = await service
                    .activate(drafted.patchId)
                    .catch((error) => {
                    strict_1.default.fail(`${refused}: ${String(error.message)}`);
                });
                strict_1.default.equal(activated.status, 'activated', refused);
            };
            const rolledBack = async () => strict_1.default.equal((await service.rollback()).status, 'rolledBack');
            await ship({ kind: 'changeSet', patches: example.patches.slice(0, -1) }, 'the record types and the plan did not go live');
            await ship(textField('Gate code'), 'the first field');
            await rolledBack();
            await ship(textField('Door note'), 'a rolled back text field refused the next one');
            await ship(bindPlan, 'the rate plan');
            await rolledBack();
            await ship(textField('Yard note'), 'a rolled back rate plan refused the next field');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
