"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-composed-relation-install
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const postgres_js_1 = require("../helpers/postgres.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// ADR-0066 allows re-baselining the recorded lineage. Whatever its current
// length, appendCompanyColumnSuccessor adds one optional field to a
// company-scoped entity after the recorded head. This always exercises:
//   - a first tenant's fresh install crosses more than one edge, and every
//     non-serving release -- the recorded head included -- refuses serving and
//     is bound to its exact edge;
//   - that install applies an `addColumn` to a company-scoped table, whose
//     UPDATE grant is per column (SALES-PARITY `added-company-column-...`);
//   - a second tenant replays the recorded head's create beneath the column the
//     first tenant's serving release added, and that column keeps its grant
//     (SALES-PARITY `replayed-create-keeps-later-column-grants`).
(0, node_test_1.default)('a fresh install replays a synthetic storage history: every intermediate refuses serving, an added company column is granted, and a second tenant replaying the earlier create keeps that grant', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('rebaseline-storage-history', async ({ connection, pool }) => {
        const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
        const recorded = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
        const lineage = (0, composed_application_suite_js_1.appendCompanyColumnSuccessor)(compiledApplication);
        const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(lineage);
        // The construction is the control: the recorded head is retained as
        // an intermediate, and the only storage change after it is the column.
        strict_1.default.equal(parsed.applications.length, recorded.applications.length + 1);
        strict_1.default.equal(parsed.applications.at(-2).compiled.releaseRoot, recorded.application.compiled.releaseRoot);
        // The column, and (compiler profile v4, LIST-SEARCH-1) the deferred
        // rebuild of the grown search key on the same table.
        const added = (0, composed_application_suite_js_1.companyColumnTarget)(lineage);
        const elements = (0, composed_application_suite_js_1.projectionPayload)(parsed.application.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTransition).elements;
        strict_1.default.deepEqual(elements.map((element) => element.kind), ['addColumn', 'addColumn']);
        strict_1.default.ok(elements.some((element) => element.physicalObjectName === added.column), 'one element adds the company column');
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        const refusedIntermediateRoots = [];
        const first = await (0, composed_application_suite_js_1.createRuntime)(lineage, databaseUrl, 'storage-history-first', undefined, async (observation) => {
            await strict_1.default.rejects(observation.loadActiveRuntimeDefinition, (error) => {
                strict_1.default.ok(error instanceof request_runtime_view_service_js_1.RequestRuntimeViewLoadError);
                strict_1.default.equal(error.code, 'ACTIVE_RELEASE_NOT_ADMITTED');
                return true;
            });
            refusedIntermediateRoots.push(observation.releaseRoot);
        });
        try {
            strict_1.default.equal(first.releaseRoot, parsed.application.compiled.releaseRoot);
            strict_1.default.deepEqual(refusedIntermediateRoots, [parsed.bootstrap, ...parsed.applications]
                .slice(0, -1)
                .map((release) => release.compiled.releaseRoot), 'every intermediate, the recorded head included, refuses request serving until semantic admission');
            await (0, composed_application_suite_js_1.assertFreshInstallLineageEvidence)(pool, first, lineage, connection);
            await (0, composed_application_suite_js_1.assertColumnUpdateGranted)(pool, added, 'the addColumn edge grants the column UPDATE, as the table creation grants its other mutable columns');
            await (0, composed_application_suite_js_1.assertSyntheticReplayConvergesOnRecordedHeadSchema)(pool, added.column);
            // A released parent refuses every change to its lines; a draft one
            // admits them. Proven on the serving release of this same tenant.
            await (0, composed_application_suite_js_1.assertPurchaseOrderParentGuard)(pool, first, lineage);
            const second = await (0, composed_application_suite_js_1.createRuntime)(lineage, databaseUrl, 'storage-history-second');
            try {
                strict_1.default.equal(second.releaseRoot, parsed.application.compiled.releaseRoot);
            }
            finally {
                await second.close();
            }
            await (0, composed_application_suite_js_1.assertColumnUpdateGranted)(pool, added, "replaying the recorded head's create for a second tenant keeps the grant the first tenant's serving release added");
        }
        finally {
            await first.close();
        }
    }, 
    // Replaying the whole lineage plus the synthetic successor for two
    // tenants filled the default 256 MB volume (SQLSTATE 53100).
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('relation install advances a released company table with nullable storage, scoped FK and index, exact grants and governed writes', { timeout: 300_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('relation-install', async ({ connection, pool }) => {
        const base = (0, composed_application_suite_js_1.relationInstallBase)((0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath));
        const head = (0, composed_application_suite_js_1.appendRelationSuccessor)(base);
        const storage = (0, composed_application_suite_js_1.storageTarget)((0, composed_application_runtime_js_1.parseCompiledApplication)(head).application.compiled);
        const relation = storage.relations.find((candidate) => candidate.relationId === composed_application_suite_js_1.installedRelationId);
        strict_1.default.ok(relation);
        const source = storage.entities.find((candidate) => candidate.entityId === relation.sourceEntityId);
        const target = storage.entities.find((candidate) => candidate.entityId === relation.targetEntityId);
        strict_1.default.ok(source.legalEntity);
        const column = relation.relationColumn.physicalName;
        const index = source.indexes.find((candidate) => candidate.indexKind === 'relation' &&
            candidate.columnNames.includes(column));
        strict_1.default.ok(index);
        const transition = (0, composed_application_suite_js_1.projectionPayload)((0, composed_application_runtime_js_1.parseCompiledApplication)(head).application.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTransition);
        strict_1.default.deepEqual(transition.elements.map((element) => element.kind).toSorted(), ['addColumn', 'addForeignKey', 'createIndex'].toSorted());
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        let runtime = await (0, composed_application_suite_js_1.createRuntime)(base, databaseUrl, 'relation-install');
        const invoke = (local, input) => runtime.entry.run({ headers: {} }, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `northstar.app:operation.${local}`,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: null,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        const company = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
        const orderId = (0, node_crypto_1.randomUUID)();
        const oldLineId = (0, node_crypto_1.randomUUID)();
        const createLine = (recordId, number, extra = {}) => invoke('purchase_order_line_create', {
            recordId,
            legalEntityId: company,
            values: {
                'northstar.app:field.purchase_order_line_line_number': number,
                'northstar.app:field.purchase_order_line_item_id': 'RELATION-ITEM',
                'northstar.app:field.purchase_order_line_ordered_quantity': '5',
                'northstar.app:field.purchase_order_line_unit_price': '7',
            },
            relations: {
                [composed_application_suite_js_1.RETIRED_PURCHASE_ORDER_IDS.lineRelationId]: orderId,
                ...extra,
            },
        });
        const readLink = async (recordId) => (await pool.query(`SELECT ${(0, composed_application_suite_js_1.quoteSqlIdentifier)(column)}::text AS link FROM north_star_module.${(0, composed_application_suite_js_1.quoteSqlIdentifier)(source.physicalTableName)}
          WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3`, [
            runtime.identity.tenantId,
            runtime.identity.environmentId,
            recordId,
        ])).rows[0]?.link;
        try {
            await invoke('purchase_order_create', {
                recordId: orderId,
                legalEntityId: company,
                relations: {},
                values: {
                    'northstar.app:field.purchase_order_supplier_party_id': 'RELATION-SUPPLIER',
                    'northstar.app:field.purchase_order_currency': 'CAD',
                    'northstar.app:field.purchase_order_order_date': '2026-10-04T00:00:00.000Z',
                    'northstar.app:field.purchase_order_expected_date': '2026-10-05T00:00:00.000Z',
                    'northstar.app:field.purchase_order_notes': 'relation install fixture',
                },
            });
            await createLine(oldLineId, '1');
            const before = await pool.query(`SELECT EXISTS (
          SELECT 1 FROM information_schema.columns WHERE table_schema = 'north_star_module' AND table_name = $1 AND column_name = $2
        ) AS present`, [source.physicalTableName, column]);
            strict_1.default.equal(before.rows[0]?.present, false, 'the released base must not already contain the new relation column');
            await runtime.close();
            try {
                runtime = await (0, composed_application_suite_js_1.createRuntime)(head, databaseUrl, 'relation-install');
            }
            catch (error) {
                const code = error?.code;
                if (error instanceof Error && typeof code === 'string')
                    throw new Error(`${code}: ${error.message}`, { cause: error });
                throw error;
            }
            // A refused upgrade keeps the verified release live and records only
            // CUSTOMIZE_UPGRADE_FAILED, so the install's cause never reaches the
            // caller. A fresh tenant crossing the same edge has no live release
            // to keep: it throws that cause, which is named here.
            const headRoot = (0, composed_application_runtime_js_1.parseCompiledApplication)(head).application.compiled.releaseRoot;
            if (runtime.releaseRoot !== headRoot) {
                const upgrade = runtime.customizationUpgrade;
                const refused = upgrade && 'code' in upgrade ? upgrade.code : 'no refusal code';
                try {
                    const diagnosis = await (0, composed_application_suite_js_1.createRuntime)(head, databaseUrl, 'relation-install-diagnosis');
                    await diagnosis.close();
                }
                catch (error) {
                    const code = error?.code;
                    throw new Error(`relation install did not advance (${refused}); a fresh tenant crossing the edge fails with ${typeof code === 'string' ? `${code}: ` : ''}${error instanceof Error ? error.message : String(error)}`, { cause: error });
                }
                strict_1.default.fail(`relation install did not advance (${refused}) although a fresh tenant crosses the same edge`);
            }
            const columns = await pool.query(`SELECT data_type, is_nullable, column_default FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1 AND column_name = $2`, [source.physicalTableName, column]);
            strict_1.default.deepEqual(columns.rows, [
                { data_type: 'uuid', is_nullable: 'YES', column_default: null },
            ]);
            strict_1.default.equal(await readLink(oldLineId), null, 'install leaves pre-existing business rows unlinked');
            const fk = await pool.query(`SELECT pg_get_constraintdef(oid) AS definition, confrelid::regclass::text AS target
             FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2`, [
                `north_star_module.${(0, composed_application_suite_js_1.quoteSqlIdentifier)(source.physicalTableName)}`,
                relation.foreignKey.physicalName,
            ]);
            strict_1.default.equal(fk.rows.length, 1);
            strict_1.default.equal(fk.rows[0].target, `north_star_module.${target.physicalTableName}`);
            strict_1.default.match(fk.rows[0].definition, /FOREIGN KEY \(tenant_id, environment_id, legal_entity_id,/u, 'the added FK retains company scope');
            strict_1.default.match(fk.rows[0].definition, /REFERENCES .*\(tenant_id, environment_id, legal_entity_id, record_id\) ON UPDATE RESTRICT ON DELETE RESTRICT/u);
            const installedIndex = await pool.query(`SELECT pg_get_indexdef(i.indexrelid) AS definition, i.indisvalid FROM pg_index i
           JOIN pg_class c ON c.oid = i.indexrelid WHERE i.indrelid = $1::regclass AND c.relname = $2`, [
                `north_star_module.${(0, composed_application_suite_js_1.quoteSqlIdentifier)(source.physicalTableName)}`,
                index.physicalName,
            ]);
            strict_1.default.equal(installedIndex.rows.length, 1);
            strict_1.default.equal(installedIndex.rows[0].indisvalid, true);
            strict_1.default.ok(installedIndex.rows[0].definition.includes(`(tenant_id, environment_id, legal_entity_id, ${column})`));
            await (0, composed_application_suite_js_1.assertColumnUpdateGranted)(pool, { table: source.physicalTableName, column }, 'the added relation gets column UPDATE, never table UPDATE');
            const originalRelation = storage.relations.find((candidate) => candidate.relationId ===
                composed_application_suite_js_1.RETIRED_PURCHASE_ORDER_IDS.lineRelationId);
            const grants = await pool.query(`SELECT column_name, privilege_type, is_grantable FROM information_schema.column_privileges
           WHERE table_schema = 'north_star_module' AND table_name = $1 AND grantee = 'north_star_module_runtime'
             AND column_name = ANY($2::text[]) ORDER BY column_name, privilege_type`, [
                source.physicalTableName,
                [column, originalRelation.relationColumn.physicalName],
            ]);
            const privileges = (name) => grants.rows
                .filter((row) => row.column_name === name)
                .map(({ privilege_type, is_grantable }) => ({
                privilege_type,
                is_grantable,
            }));
            strict_1.default.deepEqual(privileges(column), privileges(originalRelation.relationColumn.physicalName), 'added and creation-time relation columns have identical privileges');
            const linkedLineId = (0, node_crypto_1.randomUUID)();
            const result = await createLine(linkedLineId, '2', {
                [composed_application_suite_js_1.installedRelationId]: orderId,
            });
            strict_1.default.equal(result.outcome, 'succeeded');
            strict_1.default.equal(await readLink(linkedLineId), orderId, 'a governed gateway write persists the installed relation');
            const foreignCompany = (0, node_crypto_1.randomUUID)();
            const foreignOrder = (0, node_crypto_1.randomUUID)();
            const master = storage.entities.find((candidate) => candidate.legalEntityMaster !== undefined);
            const code = master.legalEntityMaster.fieldColumns.code;
            await (0, composed_application_suite_js_1.copyRelationFixtureRow)(pool, master.physicalTableName, company, {
                record_id: foreignCompany,
                [code]: 'REL-FOREIGN',
                [master.legalEntityMaster.fieldColumns.isDefault]: false,
            });
            const number = target.columns.find((candidate) => candidate.canonicalFieldId ===
                'northstar.app:field.purchase_order_number').physicalName;
            await (0, composed_application_suite_js_1.copyRelationFixtureRow)(pool, target.physicalTableName, orderId, {
                record_id: foreignOrder,
                legal_entity_id: foreignCompany,
                [number]: 'REL-FOREIGN-PO',
            });
            const refusedLineId = (0, node_crypto_1.randomUUID)();
            await strict_1.default.rejects(createLine(refusedLineId, '3', {
                [composed_application_suite_js_1.installedRelationId]: foreignOrder,
            }), (error) => {
                strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
                // G16 A3: a foreign-company target refuses as an unknown id
                // does, by the installed link's name.
                strict_1.default.equal(error.code, 'MODULE_RELATION_TARGET_NOT_FOUND');
                strict_1.default.equal(error.subjectId, composed_application_suite_js_1.installedRelationId);
                return true;
            });
            strict_1.default.equal(await readLink(refusedLineId), undefined, 'foreign-company gateway refusal writes no line');
            await strict_1.default.rejects(pool.query(`UPDATE north_star_module.${(0, composed_application_suite_js_1.quoteSqlIdentifier)(source.physicalTableName)} SET ${(0, composed_application_suite_js_1.quoteSqlIdentifier)(column)} = $1 WHERE record_id = $2`, [foreignOrder, linkedLineId]), (error) => error.code === '23503', 'the persisted FK refuses a foreign-company target independently of the gateway');
            strict_1.default.equal(await readLink(linkedLineId), orderId, 'the rejected FK write leaves the valid link unchanged');
        }
        finally {
            await runtime.close();
        }
    }, 
    // As above: the design grew past the default 256 MB (53100, batch 286).
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
