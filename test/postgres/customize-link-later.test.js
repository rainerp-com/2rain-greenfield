"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-560 (estimate 237 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const EQUIPMENT_ENTITY = 'northstar.app:entity.custom_equipment';
const LINK = 'northstar.app:relation.custom_equipment_parent_unit';
(0, node_test_1.default)('a link added to a published type with rows is a nullable column that replays and rolls back', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-link-later', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-link-later',
            compiledApplication: customization_fixture_js_1.compiledApplication,
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const service = await (0, composition_root_js_1.openCustomizeService)(options);
        const save = async (change) => {
            const draft = await service.service.draft(change, 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.service.approve(draft.patchId);
            return service.service.activate(draft.patchId);
        };
        const physical = async () => (await pool.query(`SELECT table_schema, table_name, column_name, is_nullable, data_type
                 FROM information_schema.columns
                WHERE table_schema NOT IN ('pg_catalog','information_schema')
                ORDER BY table_schema, table_name, ordinal_position`)).rows;
        const first = (0, node_crypto_1.randomUUID)();
        const second = (0, node_crypto_1.randomUUID)();
        try {
            const published = await save(customization_fixture_js_1.equipment);
            strict_1.default.equal((await (0, customization_fixture_js_1.createEquipment)(runtime, first)).outcome, 'succeeded');
            const before = await physical();
            // Required: refused at drafting with the declared rule, nothing
            // stored. The target differs from the source, so the same-type
            // refusal cannot be the one that fires.
            const refused = await service.service.draft({
                kind: 'addLink',
                entity: EQUIPMENT_ENTITY,
                label: 'Owner',
                target: 'northstar.app:entity.party',
                required: true,
            }, 'declarativeEditor');
            strict_1.default.equal(refused.status, 'unsupported', JSON.stringify(refused));
            strict_1.default.equal(refused.missingCapability, 'a required link on a published record type');
            strict_1.default.deepEqual(await physical(), before);
            // Optional: a live upgrade of the published type, which has a row.
            const linked = await save({
                kind: 'addLink',
                entity: EQUIPMENT_ENTITY,
                label: 'Parent unit',
                target: EQUIPMENT_ENTITY,
            });
            strict_1.default.notEqual(linked.releaseId, published.releaseId);
            const after = await physical();
            const added = after.filter((column) => !before.some((old) => old.table_schema === column.table_schema &&
                old.table_name === column.table_name &&
                old.column_name === column.column_name));
            const relationColumns = added.filter((column) => column.data_type === 'uuid');
            strict_1.default.equal(relationColumns.length, 1, JSON.stringify(added));
            const column = relationColumns[0];
            strict_1.default.equal(column.is_nullable, 'YES');
            const table = `"${column.table_schema}"."${column.table_name}"`;
            const name = `"${column.column_name}"`;
            // Existing rows keep null; the foreign key keeps the tenant scope.
            const link = async (id) => (await pool.query(`SELECT ${name}::text AS link FROM ${table} WHERE record_id = $1`, [id])).rows.map((row) => row.link);
            strict_1.default.deepEqual(await link(first), [null]);
            const foreignKey = await pool.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
              WHERE contype='f' AND conrelid = $1::regclass
                AND pg_get_constraintdef(oid) LIKE '%' || $2 || '%'`, [table, column.column_name]);
            strict_1.default.equal(foreignKey.rows.length, 1);
            strict_1.default.match(foreignKey.rows[0].definition, /tenant_id/u);
            strict_1.default.match(foreignKey.rows[0].definition, /environment_id/u);
            // A new record picks the link; the old one stays empty.
            const created = await runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
                confirmationGrant: null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                input: {
                    recordId: second,
                    relations: { [LINK]: first },
                    values: {
                        [customization_fixture_js_1.EQUIPMENT.name]: 'Forklift 4',
                        [customization_fixture_js_1.EQUIPMENT.serial]: 'FL-0004',
                        [customization_fixture_js_1.EQUIPMENT.purchaseDate]: '2026-11-02',
                        [customization_fixture_js_1.EQUIPMENT.status]: customization_fixture_js_1.EQUIPMENT.inService,
                    },
                },
                operationId: customization_fixture_js_1.EQUIPMENT.create,
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            }, runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            strict_1.default.deepEqual(await link(second), [first]);
            strict_1.default.deepEqual(await link(first), [null]);
            // Replay: a fresh boot from the stored patch chain serves the same
            // release, the same rows and the same physical shape.
            const status = await service.service.status();
            strict_1.default.equal(status.activeReleaseId, linked.releaseId);
            await service.close();
            await runtime.close();
            const replayed = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
            const again = await (0, composition_root_js_1.openCustomizeService)(options);
            try {
                strict_1.default.equal(replayed.activeReleaseId, linked.releaseId);
                strict_1.default.deepEqual(await physical(), after);
                const listed = (await (0, customization_fixture_js_1.listEquipment)(replayed)).records.map((record) => record.recordId);
                strict_1.default.ok(listed.includes(first) && listed.includes(second));
                // Rollback: the previous release serves; no row is lost.
                const rolledBack = await again.service.rollback();
                strict_1.default.equal(rolledBack.releaseId, published.releaseId);
                strict_1.default.equal((await again.service.status()).activeReleaseId, published.releaseId);
                strict_1.default.deepEqual(await link(first), [null]);
                strict_1.default.deepEqual(await link(second), [first]);
                await again.close();
                await replayed.close();
                // The rolled-back release serves without the link: a record is
                // still created on it with the extra nullable column in place,
                // and a record that names the link is refused.
                const old = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
                try {
                    strict_1.default.equal(old.activeReleaseId, published.releaseId);
                    const third = (0, node_crypto_1.randomUUID)();
                    strict_1.default.equal((await (0, customization_fixture_js_1.createEquipment)(old, third)).outcome, 'succeeded');
                    strict_1.default.deepEqual(await link(third), [null]);
                    await strict_1.default.rejects(old.entry.run({ headers: { authorization: 'local' } }, (view) => old.operationGateway.invoke(view, {
                        confirmationGrant: null,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        input: {
                            recordId: (0, node_crypto_1.randomUUID)(),
                            relations: { [LINK]: first },
                            values: {
                                [customization_fixture_js_1.EQUIPMENT.name]: 'Forklift 5',
                                [customization_fixture_js_1.EQUIPMENT.serial]: 'FL-0005',
                                [customization_fixture_js_1.EQUIPMENT.purchaseDate]: '2026-11-03',
                                [customization_fixture_js_1.EQUIPMENT.status]: customization_fixture_js_1.EQUIPMENT.inService,
                            },
                        },
                        operationId: customization_fixture_js_1.EQUIPMENT.create,
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    }, old.operationMediation.issueInvocation(view, 'UI'))), { code: 'MODULE_RELATION_UNSUPPORTED' });
                }
                finally {
                    await old.close();
                }
            }
            finally {
                await again.close().catch(() => undefined);
                await replayed.close().catch(() => undefined);
            }
        }
        finally {
            await service.close().catch(() => undefined);
            await runtime.close().catch(() => undefined);
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
