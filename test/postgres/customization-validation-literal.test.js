"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-203 (estimate 424 s)
require("../helpers/use-orders-design.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const pg_1 = require("pg");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
const validation_js_1 = require("../fixtures/g2/party/validation.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
(0, node_test_1.default)('literal validation checks changed values, keeps old records and refuses an older serving reader', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-validation', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-validation',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const entityId = 'northstar.app:entity.item';
            const price = 'northstar.app:field.item_price_cad';
            const name = 'northstar.app:field.item_name';
            const issue = (sku, value, recordId = (0, node_crypto_1.randomUUID)()) => world.invoke('item_create', {
                recordId,
                relations: {},
                values: {
                    [name]: `Validation ${sku}`,
                    [price]: value,
                    'northstar.app:field.item_sku': sku,
                    'northstar.app:field.item_base_unit': 'EA',
                },
            }, { actor: 'buyer' });
            const apply = (recordId, expectedRevision, patch) => world.invoke('item_update', { recordId, expectedRevision, patch }, { actor: 'buyer' });
            const recordId = (0, node_crypto_1.randomUUID)();
            const baseline = await issue('GUARD-OLD', '1', recordId);
            strict_1.default.equal(baseline.outcome, 'succeeded');
            const target = (await opened.service.targets()).validationTargets?.find((candidate) => candidate.entityId === entityId);
            strict_1.default.ok(target);
            const message = 'Enter a price of at least $10.';
            const patch = (0, validation_draft_js_1.literalValidationDraft)(target, {
                fieldId: price,
                check: 'minimum',
                limit: '10',
                message,
            });
            const draft = await opened.service.draft(patch, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            strict_1.default.match(draft.renderedDiff, /Enter a price of at least/u);
            await opened.service.approve(draft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('bae7e49e88bfde2257b4a0cb499af9fb9f121e74', async (run) => {
                await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(draft.patchId);
                const refused = await read();
                strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refused.message ?? '', /operation-catalog requires version 3/u);
            });
            await strict_1.default.rejects(() => issue('GUARD-NEW', '9.9999'), {
                code: 'MODULE_VALIDATION_REFUSED',
                message,
            });
            const agent = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                approve: () => Promise.resolve(true),
            });
            const discover = () => agent.call('erp_discover', {
                mode: 'contracts',
                canonicalIds: ['northstar.app:operation.item_create'],
            });
            strict_1.default.match(JSON.stringify((await discover()).content), /Enter a price of at least/u);
            const unrelated = await apply(recordId, 1, {
                [name]: 'An unrelated edit',
            });
            strict_1.default.equal(unrelated.outcome, 'succeeded');
            const sameValue = await apply(recordId, 2, { [price]: '1' });
            strict_1.default.equal(sameValue.outcome, 'succeeded');
            await strict_1.default.rejects(() => apply(recordId, 3, { [price]: '5' }), {
                code: 'MODULE_VALIDATION_REFUSED',
                message,
            });
            strict_1.default.equal((await world.read('item', recordId)).revision, 3);
            strict_1.default.equal((await apply(recordId, 3, { [price]: '10' })).outcome, 'succeeded');
            await opened.service.rollback();
            strict_1.default.doesNotMatch(JSON.stringify((await discover()).content), /Enter a price of at least/u);
            strict_1.default.equal((await issue('GUARD-BACK', '5')).outcome, 'succeeded');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('live date validation uses the tenant business period under the module role', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('live-validation-date', async (runtime) => {
        const { tenantId } = runtime.contexts.a;
        // Put the tenant boundary twelve hours from now, on the previous
        // UTC day. This keeps both sample dates stable throughout the test.
        await (0, business_calendar_seed_js_1.seedBusinessCalendar)(runtime.adminPool, {
            tenantId,
            timeZone: 'Etc/GMT+12',
            boundary: (await runtime.adminPool.query("SELECT ((transaction_timestamp() AT TIME ZONE 'UTC')::time)::text AS boundary")).rows[0].boundary,
        });
        const { rows: [dates], } = await runtime.adminPool.query(`SELECT d::text AS today,(d+1)::text AS tomorrow FROM north_star_internal.inventory_business_period($1,transaction_timestamp()) d`, [tenantId]);
        strict_1.default.ok(dates);
        const create = (date) => (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.name]: 'Contact',
                [definition_js_1.PARTY_IDS.fieldIds.number]: (0, node_crypto_1.randomUUID)(),
                [validation_js_1.contactDate]: date,
            },
        });
        strict_1.default.equal((await create(dates.today)).outcome, 'succeeded');
        await strict_1.default.rejects(create(dates.tomorrow), {
            code: 'MODULE_VALIDATION_REFUSED',
            message: 'Use today or an earlier contact date.',
        });
    }, (0, validation_js_1.datedPartyDefinition)());
});
(0, node_test_1.default)('verification creates use the compiled fixture overrides even when generated values would pass', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('compiled-formula-fixtures', async (runtime) => {
        const party = runtime.storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.party);
        const column = party.columns.find((field) => field.canonicalFieldId === validation_js_1.contactDate);
        const { witnesses } = (0, helpers_js_1.projectionPayload)(runtime.compiled, index_js_1.PROJECTION_FAMILY_IDS.formulaRule);
        const expected = new Set(witnesses.map(({ satisfying }) => satisfying.values[validation_js_1.contactDate]?.value));
        const { rows } = await runtime.adminPool.query(`SELECT ${(0, pg_1.escapeIdentifier)(column.physicalName)}::text AS day FROM north_star_module.${(0, pg_1.escapeIdentifier)(party.physicalTableName)}
         WHERE tenant_id=$1`, [runtime.contexts.a.tenantId]);
        strict_1.default.ok(rows.length > witnesses.length);
        strict_1.default.deepEqual(new Set(rows.map((row) => row.day)), expected);
    }, (0, validation_js_1.datedPartyDefinition)());
});
for (const action of ['create', 'update'])
    (0, node_test_1.default)(`verification detects a formula ${action} that changed its target before reporting refusal`, async (t) => {
        await (0, runtime_harness_js_1.withRealPartyRuntime)(`formula-refused-${action}`, async (runtime) => {
            const interpreter = module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter.forReleaseVerification(runtime.runtimePool, (0, runtime_harness_js_1.humanActorIssuer)());
            const execute = interpreter.execute.bind(interpreter);
            const view = runtime.views.a;
            t.mock.method(interpreter, 'execute', async (request) => {
                if ('arguments' in request)
                    return execute(request);
                try {
                    return await execute(request);
                }
                catch (error) {
                    if (request.definition.operationId !==
                        `${definition_js_1.PARTY_IDS.namespace}:operation.party_${action}` ||
                        !(error instanceof Error &&
                            'code' in error &&
                            error.code === 'MODULE_VALIDATION_REFUSED'))
                        throw error;
                    const { recordId } = request.input;
                    // Simulate a committed partial write behind the matching error.
                    // The update leaves the revision untouched so a revision-only
                    // readback would miss it.
                    const entity = runtime.storage.entities.find((e) => e.entityId === definition_js_1.PARTY_IDS.entityIds.party);
                    const table = 'north_star_module.' +
                        (0, pg_1.escapeIdentifier)(entity.physicalTableName);
                    const col = (id) => (0, pg_1.escapeIdentifier)(entity.columns.find((c) => c.canonicalFieldId === id)
                        .physicalName);
                    const sql = action === 'create'
                        ? `INSERT INTO ${table} (tenant_id, environment_id, record_id, ${col(definition_js_1.PARTY_IDS.fieldIds.name)}, ${col(definition_js_1.PARTY_IDS.fieldIds.number)})
                   VALUES ($1,$2,$3::uuid,'Fault fixture',($3::uuid)::text)`
                        : `UPDATE ${table} SET ${col(definition_js_1.PARTY_IDS.fieldIds.contactSummary)}='Changed by fault fixture'
                    WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`;
                    const written = await runtime.adminPool.query(sql, [
                        view.tenantId,
                        view.environmentId,
                        recordId,
                    ]);
                    strict_1.default.equal(written.rowCount, 1);
                    throw error;
                }
            });
            const context = runtime.contexts.a;
            const releaseId = view.release.releaseId;
            const command = {
                releaseId,
                compiledRelease: runtime.compiled,
                evidenceId: (0, release_verification_service_js_1.verificationEvidenceIdForCandidate)(context, releaseId, runtime.compiled.releaseRoot),
            };
            await strict_1.default.rejects(new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(context, command, {
                execute: interpreter.execute.bind(interpreter),
                recordNonAccepted: interpreter.recordNonAccepted.bind(interpreter),
            }), { code: 'VERIFICATION_FORMULA_TARGET_CHANGED' });
        }, (0, validation_js_1.datedPartyDefinition)());
    });
(0, node_test_1.default)('layout revisions admit the current reader, reproduce tenant bytes and refuse the preceding serving reader', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-layout-reader', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-layout-reader',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const document = await opened.service.draft({
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                entityId: 'northstar.app:entity.item',
                fieldId: 'northstar.app:field.custom_item_evidence',
                label: 'Evidence',
                type: 'files',
                maxCount: 1,
                required: false,
                allowedCategoryIds: [],
            }, 'visualBuilder');
            strict_1.default.ok(document.status === 'drafted', JSON.stringify(document));
            await opened.service.approve(document.patchId);
            await opened.service.activate(document.patchId);
            const { layoutCommand } = await import('../../packages/customization/src/layout-revision.js');
            const surfaceId = 'northstar.app:surface.item_detail';
            const target = (await opened.service.targets()).layouts?.find((t) => t.body.surfaceId === surfaceId && t.body.mode === 'detail');
            strict_1.default.ok(target);
            const layout = layoutCommand(target, {
                action: 'rename',
                member: target.body.sections[0].id,
                label: 'Item identification',
            });
            const draft = await opened.service.draft(layout, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('60451569e92ffe9aad3fc2c67bfa326a978b1f3c', async (run) => {
                await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run, 'northstar.app:entity.purchase_order');
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(draft.patchId);
                const refused = await read();
                strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refused.message ?? '', /surface-manifest requires version 28 and this runtime supports 27/u);
                const item = app.seededRecords.find((row) => row.operationId === 'northstar.app:operation.item_create');
                strict_1.default.ok(item);
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', 'northstar.app:surface.item_detail');
                url.searchParams.set('record', item.recordId);
                const page = await fetch(url);
                strict_1.default.equal(page.status, 200);
                const html = await page.text();
                strict_1.default.match(html, /<h2>Item identification<\/h2>/u);
                strict_1.default.match(html, /data-document-field="northstar.app:field.custom_item_evidence"/u);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('the archived 39 reader answers a query, then refuses a released record button by name', { timeout: 600_000 }, async () => {
    await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('a7e5accd5aab0269cb7a60beacf8e208eb783463', async (run) => {
        await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
        await (0, postgres_js_1.withEphemeralPostgres)('customize-popup-reader', async ({ connection }) => {
            const options = {
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug: 'customize-popup-reader',
                compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
            };
            const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
            const opened = await (0, composition_root_js_1.openCustomizeService)(options);
            try {
                const surface = 'northstar.app:surface.item_detail';
                const target = (await opened.service.targets()).popupActions?.find((o) => o.surface === surface && o.target.kind === 'update');
                strict_1.default.ok(target, 'Customize offers the Item update Task');
                const { popupCommand, popupOptionId } = await import('../../packages/customization/src/popup-revision.js');
                const draft = await opened.service.draft(popupCommand([target], {
                    option: popupOptionId(target),
                    label: 'Edit item note',
                    inputs: [
                        {
                            binding: 'northstar.app:field.item_description',
                            source: 'entry',
                        },
                    ],
                }), 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await opened.service.approve(draft.patchId);
                const record = app.seededRecords.find((r) => r.operationId.endsWith(':operation.item_create'));
                strict_1.default.ok(record);
                const historicalRead = async () => (await run(archived_runtime_process_js_1.archivedStockCountQuery, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                    queryId: 'northstar.app:query.item_get',
                    args: { includeArchived: false, recordId: record.recordId },
                }));
                const served = await historicalRead();
                strict_1.default.equal(served.outcome, 'queried', JSON.stringify(served));
                strict_1.default.deepEqual(served.records?.map((row) => row.recordId), [record.recordId]);
                await opened.service.activate(draft.patchId);
                const refusal = await historicalRead();
                strict_1.default.equal(refusal.outcome, 'refused');
                strict_1.default.equal(refusal.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refusal.message ?? '', /surface-manifest requires version 40 and this runtime supports 39/u);
            }
            finally {
                await opened.close();
                await app.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    });
});
