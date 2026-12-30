"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-499 (estimate 214 s)
require("../helpers/use-orders-design.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const address_provider_js_1 = require("../../packages/postgres-provider/src/address-provider.js");
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const canonical_model_1 = require("@north-star/canonical-model");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const postgres_js_1 = require("../helpers/postgres.js");
const previousReader = 'eda6d12ffc4d38ba84146b712c3bbeed1eabb729';
const address = {
    kind: 'addAddressField',
    schemaVersion: 'v6',
    entity: 'northstar.app:entity.item',
    fieldId: 'northstar.app:field.custom_item_site',
    label: 'Site',
    required: false,
};
(0, node_test_1.default)('Address publication preserves the old envelope, stops the prior reader, and serves governed user text without a provider', { timeout: 600000 }, async (testContext) => {
    await (0, postgres_js_1.withEphemeralPostgres)('address-connector', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = {
            databaseUrl,
            tenantSlug: 'address-connector',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const draft = await opened.service.draft(address, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)(previousReader, async (run) => {
                await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
                const parse = (await run(`import {readFileSync} from 'node:fs';import {parseCustomizationPatch} from './packages/customization/src/patch.ts';console.log(JSON.stringify(parseCustomizationPatch(JSON.parse(readFileSync(process.argv[2],'utf8')))));`, address));
                strict_1.default.equal(parse.status, 'unsupported');
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(draft.patchId);
                const refusal = await read();
                strict_1.default.equal(refusal.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refusal.message ?? '', new RegExp(`surface-manifest requires version ${canonical_model_1.ADDRESS_FIELD_READER}`));
            });
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const recordId = (0, node_crypto_1.randomUUID)();
            const result = await world.invoke('item_create', {
                recordId,
                relations: {},
                values: {
                    'northstar.app:field.item_sku': 'ADDRESS-SITE',
                    'northstar.app:field.item_name': 'Site',
                    'northstar.app:field.item_base_unit': 'EA',
                    [address.fieldId]: {
                        schemaVersion: 'northstar.address-value/v1',
                        text: '15 Jasper Street',
                    },
                },
            }, { actor: 'manager' });
            strict_1.default.equal(canonical_model_1.SavedAddressSchema.parse(result.readBack?.values[address.fieldId])
                .text, '15 Jasper Street');
            const session = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: headers,
                approve: () => Promise.resolve(true),
            });
            const response = await session.call('erp_query', {
                queryId: 'northstar.app:query.item_get',
                arguments: { recordId },
                selection: [address.fieldId],
            });
            strict_1.default.equal(response.isError, false, JSON.stringify(response.content));
            strict_1.default.match(JSON.stringify(response.content), /15 Jasper Street/u);
            const before = await app.runtime.entry.run({ headers }, async (view) => {
                const b = canonical_model_1.AddressProjectionSchema.parse(view.projections.connector?.payload).bindings[0];
                const t = { fieldId: b.fieldId, recordId, companyId: agent_world_js_1.COMPANY };
                strict_1.default.deepEqual(await app.runtime.addresses.pin(view, t, b.mapQueryId), { status: 'unavailable' });
                const gateway = app.runtime.addresses;
                let install = await gateway.configure(view, agent_world_js_1.COMPANY, {
                    provider: 'fake',
                    account: 'dispatch',
                    enrichment: true,
                    calls: 50,
                    budgetMicros: 0,
                    enabled: true,
                });
                strict_1.default.ok(install);
                const write = async (text, revision) => {
                    const changed = await world.invoke('item_update', {
                        recordId,
                        expectedRevision: revision,
                        patch: {
                            [address.fieldId]: {
                                schemaVersion: 'northstar.address-value/v1',
                                text,
                                locateFor: {
                                    companyId: agent_world_js_1.COMPANY,
                                    installationId: install,
                                },
                            },
                        },
                    });
                    strict_1.default.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
                    strict_1.default.equal(canonical_model_1.SavedAddressSchema.parse(changed.readBack?.values[address.fieldId]).text, text);
                    return changed.readBack.revision;
                };
                let revision = await write('Address A', result.readBack.revision);
                const unavailable = testContext.mock.method(address_provider_js_1.FakeAddressProvider.prototype, 'geocode', async () => {
                    throw new address_provider_js_1.AddressProviderError('unavailable');
                });
                strict_1.default.equal(await gateway.workOne(view), true);
                strict_1.default.equal(unavailable.mock.callCount(), 1);
                const originalRead = await world.read('item', recordId);
                strict_1.default.equal(canonical_model_1.SavedAddressSchema.parse(originalRead.values[address.fieldId])
                    .text, 'Address A');
                unavailable.mock.restore();
                // Resolve B only after C has committed, in the real worker's I/O window.
                revision = await write('Address B', revision);
                const fake = new address_provider_js_1.FakeAddressProvider();
                const geocode = fake.geocode.bind(fake);
                const delayed = testContext.mock.method(address_provider_js_1.FakeAddressProvider.prototype, 'geocode', async (text) => {
                    strict_1.default.equal(text, 'Address B');
                    revision = await write('Address C', revision);
                    return geocode(text);
                });
                // A's retry is still queued; identify B without depending on elapsed time.
                await pool.query("UPDATE platform.address_geocodes SET available_at='infinity' WHERE attempts>0 AND record_id=$1", [recordId]);
                strict_1.default.equal(await gateway.workOne(view), true);
                strict_1.default.equal(delayed.mock.callCount(), 1);
                delayed.mock.restore();
                const late = await pool.query("SELECT state,latitude,longitude FROM platform.address_geocodes WHERE record_id=$1 AND attempts=1 AND state='held'", [recordId]);
                strict_1.default.deepEqual(late.rows, [{ state: 'held', latitude: null, longitude: null }], 'the late geocode was accepted after the source address changed');
                strict_1.default.deepEqual(await gateway.pin(view, t, b.mapQueryId), {
                    status: 'locating',
                });
                strict_1.default.equal(await gateway.workOne(view), true);
                const pin = await gateway.pin(view, t, b.mapQueryId);
                strict_1.default.equal(pin.status, 'ready');
                strict_1.default.ok(pin.status === 'ready');
                const current = await geocode('Address C');
                strict_1.default.equal(Number(pin.pin.latitude), Number(current.latitude));
                strict_1.default.equal(Number(pin.pin.longitude), Number(current.longitude));
                // A shared master's text is the same while installation-specific coordinates stay private.
                const otherCompany = (0, node_crypto_1.randomUUID)();
                await (0, composed_application_runtime_js_1.provisionInventoryScope)(pool, app.runtime.identity, view.release.contentHash, {
                    ...composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                    legalEntityId: otherCompany,
                    entityCode: 'OTHER-SITE',
                    entityName: 'Other company',
                });
                const otherInstallation = await gateway.configure(view, otherCompany, {
                    provider: 'fake',
                    account: 'other-dispatch',
                    enrichment: true,
                    calls: 50,
                    budgetMicros: 0,
                    enabled: true,
                });
                strict_1.default.ok(otherInstallation && otherInstallation !== install);
                strict_1.default.deepEqual(await gateway.pin(view, { ...t, companyId: otherCompany }, b.mapQueryId), {
                    status: 'unavailable',
                }, 'the other company received a provider pin for this shared record');
                strict_1.default.equal((await gateway.pin(view, t, b.mapQueryId)).status, 'ready');
                for (const change of ['installation', 'release']) {
                    revision = await write('Change ' + change, revision);
                    const saved = (await world.read('item', recordId)).values;
                    const savedRevision = canonical_model_1.SavedAddressSchema.parse(saved[address.fieldId]).revision;
                    const interrupted = testContext.mock.method(address_provider_js_1.FakeAddressProvider.prototype, 'geocode', async (text) => {
                        if (change === 'installation') {
                            install = await gateway.configure(view, agent_world_js_1.COMPANY, {
                                provider: 'fake',
                                account: 'replacement',
                                enrichment: true,
                                calls: 50,
                                budgetMicros: 0,
                                enabled: true,
                            });
                            strict_1.default.ok(install);
                        }
                        else {
                            await opened.service.rollback();
                        }
                        return geocode(text);
                    });
                    strict_1.default.equal(await gateway.workOne(view), true);
                    strict_1.default.equal(interrupted.mock.callCount(), 1);
                    interrupted.mock.restore();
                    const rejected = await pool.query('SELECT state,latitude,longitude FROM platform.address_geocodes WHERE record_id=$1 AND address_revision=$2', [recordId, savedRevision]);
                    strict_1.default.deepEqual(rejected.rows, [
                        { state: 'held', latitude: null, longitude: null },
                    ]);
                    if (change === 'release')
                        return saved;
                }
                throw new Error('Expected the rollback during the provider response');
            });
            // All scalar components disappear from the logical record and return together.
            const rolledBack = (await world.read('item', recordId)).values;
            strict_1.default.deepEqual(Object.keys(before).filter((key) => !(key in rolledBack)), [address.fieldId]);
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const restored = await world.read('item', recordId);
            strict_1.default.deepEqual(restored.values, before);
            const manual = {
                schemaVersion: 'northstar.address-value/v1',
                text: 'Surveyed site',
                city: 'Edmonton',
                pin: {
                    kind: 'user',
                    latitude: '53.54612450',
                    longitude: '-113.49382290',
                },
            };
            await world.invoke('item_update', {
                recordId,
                expectedRevision: restored.revision,
                patch: { [address.fieldId]: manual },
            });
            const stored = await world.read('item', recordId);
            const value = canonical_model_1.SavedAddressSchema.parse(stored.values[address.fieldId]);
            strict_1.default.deepEqual(value, { ...manual, revision: value.revision });
            const invalid = {
                ...manual,
                text: 'Invalid pin',
                pin: { ...manual.pin, latitude: '91' },
            };
            await strict_1.default.rejects(world.invoke('item_update', {
                recordId,
                expectedRevision: stored.revision,
                patch: { [address.fieldId]: invalid },
            }), { code: 'MODULE_FIELD_VALUE_INVALID' });
            strict_1.default.deepEqual((await world.read('item', recordId)).values[address.fieldId], value);
            // Reader 32. No commit ever carried a reader capped at 31, so build
            // one: this tree's production loader with its surface cap lowered to
            // the Address field rung. It serves the Address field release and
            // refuses the release that adds a map placement.
            const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
            const surfaceId = 'northstar.app:surface.item_detail';
            const sections = authored.surfaces
                .find((s) => s.surfaceId === surfaceId)
                .slots.find((s) => s.slot === 'sections');
            const mapDraft = await opened.service.draft({
                kind: 'addMapPlacement',
                schemaVersion: 'v6',
                placementId: 'northstar.app:placement.custom_item_site_map',
                surfaceId,
                sectionId: [surfaceId, 'detail', sections.slotId, 'details'].join('/'),
                fieldId: address.fieldId,
            }, 'visualBuilder');
            strict_1.default.ok(mapDraft.status === 'drafted', JSON.stringify(mapDraft));
            await opened.service.approve(mapDraft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('HEAD', async (run) => {
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded', 'a reader 31 build refused the Address field release');
                await opened.service.activate(mapDraft.patchId);
                const refusal = await read();
                strict_1.default.equal(refusal.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', 'a reader 31 build did not refuse a map placement release by its floor');
                strict_1.default.match(refusal.message ?? '', new RegExp(`surface-manifest requires version ${canonical_model_1.ADDRESS_MAP_READER}`));
            }, async (workspace) => {
                const file = (0, node_path_1.join)(workspace, 'packages/runtime/src/request-runtime-view.ts');
                const source = await (0, promises_1.readFile)(file, 'utf8');
                const capped = source.replace(/(capability\.surface-manifest',[\s\S]*?maximumSupportedVersion: )[\w]+,/u, `$1${canonical_model_1.ADDRESS_FIELD_READER},`);
                strict_1.default.notEqual(capped, source, 'the surface cap moved');
                await (0, promises_1.writeFile)(file, capped);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
