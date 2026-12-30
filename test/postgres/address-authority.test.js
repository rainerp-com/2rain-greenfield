"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-500 (estimate 215 s)
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const canonical_model_1 = require("@north-star/canonical-model");
const address_geocodes_js_1 = require("../../packages/postgres-provider/src/address-geocodes.js");
const address_provider_js_1 = require("../../packages/postgres-provider/src/address-provider.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ITEM_FIELD = 'northstar.app:field.custom_item_location';
const SITE_ENTITY = 'northstar.app:entity.custom_site';
const SITE_FIELD = 'northstar.app:field.custom_site_location';
const value = (text, locateFor) => ({
    schemaVersion: 'northstar.address-value/v1',
    text,
    ...(locateFor && { locateFor }),
});
// CONNECT-1 fix round: each subtest isolates one guard and states its own
// failure message, so each expected-red control kills exactly one subtest.
(0, node_test_1.default)('Address connector authority, isolation, quota, expiry and late-reply guards', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('address-authority', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = { databaseUrl, tenantSlug: 'address-authority' };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 4);
        try {
            const draft = await opened.service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addAddressField',
                        schemaVersion: 'v6',
                        entity: 'northstar.app:entity.item',
                        fieldId: ITEM_FIELD,
                        label: 'Location',
                        required: false,
                    },
                    {
                        kind: 'addRecordType',
                        label: 'Site',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text' }],
                    },
                    {
                        kind: 'addAddressField',
                        schemaVersion: 'v6',
                        entity: SITE_ENTITY,
                        fieldId: SITE_FIELD,
                        label: 'Location',
                        required: false,
                    },
                ],
            }, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const gateway = app.runtime.addresses;
            const as = (actor, work) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, work);
            const sql = (actor, text, params = []) => as(actor, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (c) => (await c.query(text, params)).rows));
            const bindingOf = (view, fieldId) => canonical_model_1.AddressProjectionSchema.parse(view.projections.connector?.payload).bindings.find((b) => b.fieldId === fieldId);
            const configure = (company, account, settings = {}, actor = 'manager') => as(actor, (view) => gateway.configure(view, company, {
                provider: 'fake',
                account,
                enrichment: true,
                calls: 1000,
                budgetMicros: 0,
                enabled: true,
                ...settings,
            }));
            const newItem = async (text) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke('item_create', {
                    recordId,
                    relations: {},
                    values: {
                        'northstar.app:field.item_sku': 'ADDR-' + recordId.slice(0, 8),
                        'northstar.app:field.item_name': text,
                        'northstar.app:field.item_base_unit': 'EA',
                        // Locating saves a different text: an unchanged address keeps its
                        // revision and queues nothing.
                        [ITEM_FIELD]: value('Draft ' + text),
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return { recordId, revision: created.readBack.revision };
            };
            const save = async (item, text, locateFor, actor = 'manager', local = 'item', fieldId = ITEM_FIELD) => {
                const changed = await world.invoke(`${local}_update`, {
                    recordId: item.recordId,
                    expectedRevision: item.revision,
                    patch: { [fieldId]: value(text, locateFor) },
                }, { actor });
                strict_1.default.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
                item.revision = changed.readBack.revision;
                return canonical_model_1.SavedAddressSchema.parse(changed.readBack.values[fieldId])
                    .revision;
            };
            const jobs = async (recordId) => (await pool.query('SELECT company_id,installation_id,address_revision,state,latitude::text,reason FROM platform.address_geocodes WHERE record_id=$1 ORDER BY created_at', [recordId])).rows;
            const pin = (actor, recordId, companyId = agent_world_js_1.COMPANY) => as(actor, (view) => gateway.pin(view, { fieldId: ITEM_FIELD, recordId, companyId }, bindingOf(view, ITEM_FIELD).mapQueryId));
            const suggest = (companyId, recordId) => as('manager', (view) => gateway.suggest(view, { fieldId: ITEM_FIELD, recordId, companyId }, bindingOf(view, ITEM_FIELD).suggestQueryId, 'Jasper Avenue', (0, node_crypto_1.randomUUID)()));
            const work = (actor = 'manager') => as(actor, (view) => gateway.workOne(view));
            // Work every job that is due, so the next claim is the caller's own.
            const drain = async (actor = 'manager') => {
                while (await work(actor))
                    ;
            };
            const located = async (text, company = agent_world_js_1.COMPANY, installationId = dispatch) => {
                await drain();
                const item = await newItem(text);
                const revision = await save(item, text, {
                    companyId: company,
                    installationId,
                });
                await drain();
                const [job] = (await jobs(item.recordId)).filter((j) => j.address_revision === revision);
                strict_1.default.equal(job?.state, 'ready', JSON.stringify(job));
                return { ...item, addressRevision: revision };
            };
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const buyerRole = (await pool.query('SELECT role_id FROM platform.current_policy_memberships WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL', [tenantId, environmentId, principalId])).rows[0].role_id;
            const grantBuyerConfigure = async (granted) => {
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id,revoked_at)
               VALUES ($1,$2,$3,'northstar.runtime:permission.connector_configure','northstar.runtime:connector.address',$4)
               ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=EXCLUDED.revoked_at`, [tenantId, environmentId, buyerRole, granted ? null : new Date()]);
            };
            const scopeBuyer = async (company) => {
                const scoped = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL RETURNING legal_entity_id', [tenantId, environmentId, principalId, company]);
                strict_1.default.deepEqual(scoped.rows.map((r) => r.legal_entity_id), [company]);
            };
            const OTHER = (0, node_crypto_1.randomUUID)();
            const otherEntity = await world.invoke('legal_entity_create', {
                recordId: OTHER,
                values: {
                    'northstar.app:field.legal_entity_code': 'ADDR-B',
                    'northstar.app:field.legal_entity_name': 'Address B',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(otherEntity.outcome, 'succeeded');
            let dispatch = (await configure(agent_world_js_1.COMPANY, 'dispatch'));
            const otherDispatch = (await configure(OTHER, 'other-dispatch'));
            strict_1.default.ok(dispatch && otherDispatch && dispatch !== otherDispatch);
            // Re-enabling the same account keeps its identity (D4); its own
            // subtest asserts that, so the others only follow the current one.
            const restoreDispatch = async () => {
                dispatch = (await configure(agent_world_js_1.COMPANY, 'dispatch'));
            };
            await t.test('configuring a provider needs the declared write permission, checked live', async () => {
                await strict_1.default.rejects(configure(agent_world_js_1.COMPANY, 'dispatch', {}, 'buyer'), (error) => error instanceof address_provider_js_1.AddressProviderError &&
                    error.reason === 'unconfigured', 'a principal without the configure permission enabled a provider');
                await grantBuyerConfigure(true);
                try {
                    strict_1.default.ok(await configure(agent_world_js_1.COMPANY, 'dispatch', {}, 'buyer'));
                }
                finally {
                    await grantBuyerConfigure(false);
                    await restoreDispatch();
                }
                await strict_1.default.rejects(configure(agent_world_js_1.COMPANY, 'dispatch', {}, 'buyer'), address_provider_js_1.AddressProviderError, 'a revoked configure grant still enabled a provider');
            });
            await t.test('outside a store claimed for the local demo, enabling a provider refuses', async () => {
                // SIGNIN-1 slice 2b's passkey proof joins platform.address_configure.
                await pool.query("UPDATE north_star_internal.staff_store_mode SET mode='pilot'");
                try {
                    await strict_1.default.rejects(configure(agent_world_js_1.COMPANY, 'dispatch'), address_provider_js_1.AddressProviderError, 'a provider was enabled outside a store claimed for the local demo');
                }
                finally {
                    await pool.query("UPDATE north_star_internal.staff_store_mode SET mode='demo'");
                }
            });
            await t.test('a non-manager buyer locates, reads pins and gets suggestions', async () => {
                const item = await newItem('Buyer site');
                const revision = await save(item, 'Buyer site', { companyId: agent_world_js_1.COMPANY, installationId: dispatch }, 'buyer');
                strict_1.default.equal(await work('buyer'), true);
                strict_1.default.deepEqual((await jobs(item.recordId)).map((j) => [
                    j.address_revision,
                    j.state,
                ]), [[revision, 'ready']], 'a non-manager job was held instead of located');
                strict_1.default.equal((await pin('buyer', item.recordId)).status, 'ready', 'a non-manager could not read a located pin');
                const offered = await as('buyer', (view) => gateway.suggest(view, {
                    fieldId: ITEM_FIELD,
                    recordId: item.recordId,
                    companyId: agent_world_js_1.COMPANY,
                }, bindingOf(view, ITEM_FIELD).suggestQueryId, 'Buyer site', (0, node_crypto_1.randomUUID)()));
                strict_1.default.ok(offered.suggestions.length > 0);
                strict_1.default.ok((await as('buyer', (view) => gateway.installations(view))).some((i) => i.installationId === dispatch));
            });
            await t.test('an unrelated activation keeps a located pin visible', async () => {
                const item = await located('Pinned before activation');
                const before = await pin('manager', item.recordId);
                strict_1.default.equal(before.status, 'ready');
                const unrelated = await opened.service.draft({
                    kind: 'addField',
                    entity: 'northstar.app:entity.party',
                    field: { label: 'Dispatch note', type: 'text' },
                }, 'visualBuilder');
                strict_1.default.ok(unrelated.status === 'drafted');
                await opened.service.approve(unrelated.patchId);
                await opened.service.activate(unrelated.patchId);
                strict_1.default.deepEqual(await pin('manager', item.recordId), before, 'an unrelated activation hid a located pin');
            });
            // A pin located for the other company on a shared Item.
            await drain();
            const shared = await newItem('Shared depot');
            const sharedRevision = await save(shared, 'Shared depot', {
                companyId: OTHER,
                installationId: otherDispatch,
            });
            strict_1.default.equal(await work(), true);
            strict_1.default.equal((await pin('manager', shared.recordId, OTHER)).status, 'ready');
            strict_1.default.ok((await suggest(OTHER, shared.recordId)).suggestions.length > 0);
            await t.test('a company-scoped principal reaches no other company through the address functions', async () => {
                await grantBuyerConfigure(true);
                await scopeBuyer(agent_world_js_1.COMPANY);
                try {
                    const visible = await sql('buyer', 'SELECT company_id FROM platform.address_installations()');
                    strict_1.default.deepEqual([...new Set(visible.map((r) => r.company_id))], [agent_world_js_1.COMPANY], 'a company-scoped principal listed another company installation');
                    strict_1.default.deepEqual(await sql('buyer', 'SELECT * FROM platform.address_installation($1)', [OTHER]), []);
                    strict_1.default.deepEqual(await sql('buyer', 'SELECT * FROM platform.address_usage($1)', [OTHER]), []);
                    strict_1.default.deepEqual(await sql('buyer', 'SELECT * FROM platform.address_pin($1,$2,$3,$4,$5,$6)', [
                        OTHER,
                        otherDispatch,
                        'northstar.app:entity.item',
                        shared.recordId,
                        ITEM_FIELD,
                        sharedRevision,
                    ]), []);
                    await strict_1.default.rejects(sql('buyer', 'SELECT platform.address_configure($1,$2,$3,$4,$5,$6,$7)', [OTHER, 'fake', 'other-dispatch', true, 10, 0, true]), { code: '42501' });
                    const enqueue = await as('buyer', (view) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (c) => (await c.query('SELECT platform.address_enqueue($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS ok', [
                        OTHER,
                        otherDispatch,
                        (0, node_crypto_1.randomUUID)(),
                        ITEM_FIELD,
                        'northstar.app:entity.item',
                        shared.recordId,
                        (0, node_crypto_1.randomUUID)(),
                        view.release.releaseId,
                        view.release.contentHash,
                        view.pointer.fence,
                        'a'.repeat(64),
                    ])).rows[0].ok));
                    strict_1.default.equal(enqueue, false);
                    // The same principal still reaches its own company.
                    strict_1.default.equal((await sql('buyer', 'SELECT * FROM platform.address_installation($1)', [agent_world_js_1.COMPANY])).length, 1);
                }
                finally {
                    await scopeBuyer(null);
                    await grantBuyerConfigure(false);
                }
            });
            await t.test('the pin read matches its own company, not only the installation named', async () => {
                await scopeBuyer(agent_world_js_1.COMPANY);
                try {
                    strict_1.default.deepEqual(await sql('buyer', 'SELECT state FROM platform.address_pin($1,$2,$3,$4,$5,$6)', [
                        agent_world_js_1.COMPANY,
                        otherDispatch,
                        'northstar.app:entity.item',
                        shared.recordId,
                        ITEM_FIELD,
                        sharedRevision,
                    ]), [], 'company A read company B pin by naming its installation');
                }
                finally {
                    await scopeBuyer(null);
                }
            });
            await t.test('the pin read matches the current installation', async () => {
                const item = await located('Installation pin');
                try {
                    const relay = await configure(agent_world_js_1.COMPANY, 'relay');
                    strict_1.default.ok(relay && relay !== dispatch);
                    strict_1.default.notEqual((await pin('manager', item.recordId)).status, 'ready', 'a replaced installation still supplied the pin');
                }
                finally {
                    await restoreDispatch();
                }
            });
            await t.test('an owned record is read only for its stored company', async () => {
                const siteId = (0, node_crypto_1.randomUUID)();
                const site = await world.invoke('custom_site_create', {
                    recordId: siteId,
                    legalEntityId: OTHER,
                    values: {
                        'northstar.app:field.custom_site_name': 'B yard',
                        [SITE_FIELD]: value('B yard'),
                    },
                });
                strict_1.default.equal(site.outcome, 'succeeded', JSON.stringify(site));
                // Let the SQL predicate be the only refusal: a query layer that
                // returns any record.
                const permissive = Object.assign(Object.create(address_geocodes_js_1.PostgresAddresses.prototype), gateway, {
                    queries: {
                        invoke: (_view, request) => Promise.resolve({
                            outcome: 'exact',
                            records: [
                                {
                                    recordId: request.arguments.recordId,
                                    archived: false,
                                },
                            ],
                        }),
                    },
                });
                const read = (via, companyId) => as('manager', (view) => via.pin(view, { fieldId: SITE_FIELD, recordId: siteId, companyId }, bindingOf(view, SITE_FIELD).mapQueryId));
                await strict_1.default.rejects(read(permissive, agent_world_js_1.COMPANY), address_provider_js_1.AddressProviderError, 'the owned-record predicate let company A read company B record');
                strict_1.default.equal((await read(permissive, OTHER)).status, 'unavailable');
                await strict_1.default.rejects(read(gateway, agent_world_js_1.COMPANY), address_provider_js_1.AddressProviderError);
            });
            await t.test('saving an owned record queues only for its stored company', async () => {
                const siteId = (0, node_crypto_1.randomUUID)();
                const site = await world.invoke('custom_site_create', {
                    recordId: siteId,
                    legalEntityId: OTHER,
                    values: {
                        'northstar.app:field.custom_site_name': 'B depot',
                        [SITE_FIELD]: value('B depot'),
                    },
                });
                strict_1.default.equal(site.outcome, 'succeeded', JSON.stringify(site));
                const record = {
                    recordId: siteId,
                    revision: site.readBack.revision,
                };
                await save(record, 'B depot north', { companyId: agent_world_js_1.COMPANY, installationId: dispatch }, 'manager', 'custom_site', SITE_FIELD);
                strict_1.default.deepEqual((await jobs(siteId)).map((j) => j.company_id), [], 'a save queued a geocode for a company that does not own the record');
                await save(record, 'B depot south', { companyId: OTHER, installationId: otherDispatch }, 'manager', 'custom_site', SITE_FIELD);
                strict_1.default.deepEqual((await jobs(siteId)).map((j) => j.company_id), [OTHER]);
            });
            await t.test('expired provider coordinates are scrubbed in bounded batches', async () => {
                const items = [
                    await located('Expiry one'),
                    await located('Expiry two'),
                    await located('Expiry three'),
                ];
                await pool.query("UPDATE platform.address_geocodes SET expires_at=clock_timestamp()-interval '1 day' WHERE record_id = ANY($1::uuid[])", [items.slice(0, 2).map((i) => i.recordId)]);
                strict_1.default.equal(await as('manager', (view) => gateway.sweep(view, 1)), 1, 'the sweeper exceeded its batch');
                strict_1.default.equal(await as('manager', (view) => gateway.sweep(view, 100)), 1, 'the sweeper scrubbed unexpired coordinates');
                for (const [index, item] of items.entries()) {
                    const [job] = await jobs(item.recordId);
                    strict_1.default.deepEqual([job?.state, job?.latitude === null, job?.reason], index < 2
                        ? ['failed', true, 'expired']
                        : ['ready', false, null]);
                }
                strict_1.default.equal((await pin('manager', items[0].recordId)).status, 'unavailable');
            });
            const quotaTest = async (account, settings, allowed, message) => {
                const previous = process.env.CI;
                process.env.CI = '1';
                const item = await newItem('Quota ' + account);
                try {
                    await configure(agent_world_js_1.COMPANY, account, settings);
                    for (let call = 0; call < allowed; call += 1)
                        await suggest(agent_world_js_1.COMPANY, item.recordId);
                    await strict_1.default.rejects(suggest(agent_world_js_1.COMPANY, item.recordId), (error) => error instanceof address_provider_js_1.AddressProviderError &&
                        error.reason === 'quota', message);
                }
                finally {
                    if (previous === undefined)
                        delete process.env.CI;
                    else
                        process.env.CI = previous;
                    await restoreDispatch();
                }
            };
            await t.test('the call limit refuses once spent', () => quotaTest('quota-calls', { provider: 'fake', calls: 2, budgetMicros: 0 }, 2, 'a call beyond the period limit was reserved'));
            await t.test('the budget refuses a call it cannot cover', () => quotaTest('quota-budget', { provider: 'google', calls: 10, budgetMicros: 150000 }, 1, 'a call beyond the period budget was reserved'));
            await t.test('a budget below one call refuses the first', () => quotaTest('quota-first', { provider: 'google', calls: 10, budgetMicros: 50000 }, 0, 'a first call costing more than the budget was reserved'));
            await t.test('quota follows the provider account through pause and switching', async () => {
                const item = await newItem('Quota account');
                try {
                    const kept = await configure(agent_world_js_1.COMPANY, 'quota-keep', {
                        calls: 5,
                    });
                    const pinned = await located('Kept pin', agent_world_js_1.COMPANY, kept);
                    await suggest(agent_world_js_1.COMPANY, item.recordId);
                    await suggest(agent_world_js_1.COMPANY, item.recordId);
                    strict_1.default.equal(await configure(agent_world_js_1.COMPANY, 'quota-keep', { enabled: false }), kept);
                    strict_1.default.equal(await configure(agent_world_js_1.COMPANY, 'quota-keep', { calls: 5 }), kept, 'pausing and re-enabling one account minted a new installation');
                    const other = await configure(agent_world_js_1.COMPANY, 'quota-other');
                    strict_1.default.notEqual(other, kept);
                    strict_1.default.equal(await configure(agent_world_js_1.COMPANY, 'quota-keep', { calls: 5 }), kept);
                    await suggest(agent_world_js_1.COMPANY, item.recordId);
                    strict_1.default.equal((await pin('manager', pinned.recordId)).status, 'ready', 'a returning account lost its located pins');
                    const usage = await sql('manager', 'SELECT installation_id, calls FROM platform.address_usage($1)', [agent_world_js_1.COMPANY]);
                    strict_1.default.equal(usage.find((u) => u.installation_id === kept)?.calls, 
                    // One located pin and three suggestions.
                    4);
                }
                finally {
                    await restoreDispatch();
                }
            });
            const lateReply = async (label, during, message) => {
                await drain();
                const item = await newItem(label);
                const revision = await save(item, label, {
                    companyId: agent_world_js_1.COMPANY,
                    installationId: dispatch,
                });
                // Bound before the mock, or the reply would call the mock again.
                const fake = new address_provider_js_1.FakeAddressProvider();
                const original = fake.geocode.bind(fake);
                const geocode = t.mock.method(address_provider_js_1.FakeAddressProvider.prototype, 'geocode', async (text) => {
                    await during(item);
                    return original(text);
                });
                try {
                    strict_1.default.equal(await work(), true);
                    strict_1.default.equal(geocode.mock.callCount(), 1);
                }
                finally {
                    geocode.mock.restore();
                    await restoreDispatch();
                }
                const [job] = (await jobs(item.recordId)).filter((j) => j.address_revision === revision);
                strict_1.default.deepEqual([job?.state, job?.latitude], ['held', null], message);
            };
            await t.test('a late geocode rechecks the address revision', () => lateReply('Revision A', async (item) => {
                // Same text, so the source digest matches; only the revision moved.
                await save(item, 'Revision B');
                await save(item, 'Revision A');
            }, 'a late geocode was accepted for a superseded revision'));
            await t.test('a late geocode rechecks the installation', () => lateReply('Installation switch', async () => {
                strict_1.default.notEqual(await configure(agent_world_js_1.COMPANY, 'relay'), dispatch);
            }, 'a late geocode was accepted after the installation changed'));
            await t.test('a late geocode rechecks enrichment', () => lateReply('Enrichment off', async () => {
                strict_1.default.ok(await configure(agent_world_js_1.COMPANY, 'dispatch', { enrichment: false }));
            }, 'a late geocode was accepted after enrichment was switched off'));
            await t.test('concurrent configure calls for one company serialize', async () => {
                // The relay installation exists, disabled. Hold its row so both
                // callers reach the same point before either can finish.
                const admin = await pool.connect();
                try {
                    await admin.query('BEGIN');
                    const held = await admin.query("SELECT 1 FROM platform.address_installations WHERE company_id=$1 AND account='relay' FOR UPDATE", [agent_world_js_1.COMPANY]);
                    strict_1.default.ok(held.rowCount);
                    let pending = 2;
                    const calls = [
                        configure(agent_world_js_1.COMPANY, 'relay', { calls: 7 }),
                        configure(agent_world_js_1.COMPANY, 'relay', { calls: 8 }),
                    ].map((call) => call.finally(() => {
                        pending -= 1;
                    }));
                    const deadline = Date.now() + 20000;
                    while (pending > 0) {
                        const waiting = await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND pid<>$1", [
                            (await admin.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,
                        ]);
                        if (waiting.rows[0].n >= 2)
                            break;
                        strict_1.default.ok(Date.now() < deadline, 'both configure calls never waited');
                        await new Promise((resolve) => setTimeout(resolve, 100));
                    }
                    await admin.query('COMMIT');
                    const settled = await Promise.allSettled(calls);
                    strict_1.default.deepEqual(settled.map((s) => s.status), ['fulfilled', 'fulfilled'], 'concurrent configure calls deadlocked: ' +
                        JSON.stringify(settled.map((s) => s.status === 'rejected'
                            ? s.reason.code
                            : null)));
                }
                finally {
                    await admin.query('ROLLBACK').catch(() => undefined);
                    admin.release();
                    await restoreDispatch();
                }
            });
            await t.test('a replaced installation gets its own history row', async () => {
                // The database clock orders history rows, not this process's.
                const since = (await pool.query('SELECT clock_timestamp()::text AS at')).rows[0].at;
                try {
                    const audit = await configure(agent_world_js_1.COMPANY, 'audit');
                    strict_1.default.ok(audit && audit !== dispatch);
                    const history = await pool.query('SELECT installation_id, change FROM platform.address_installation_history WHERE company_id=$1 AND recorded_at>=$2::timestamptz ORDER BY recorded_at, change', [agent_world_js_1.COMPANY, since]);
                    strict_1.default.deepEqual(history.rows.filter((r) => r.installation_id === dispatch), [{ installation_id: dispatch, change: 'paused' }], 'the replaced installation has no history row');
                    strict_1.default.deepEqual(history.rows.filter((r) => r.installation_id === audit), [{ installation_id: audit, change: 'enabled' }]);
                }
                finally {
                    await restoreDispatch();
                }
            });
            await t.test('a canary provider key never reaches errors, rows, tool results or output', async () => {
                const canary = 'CANARY' + (0, node_crypto_1.randomUUID)().replaceAll('-', '');
                const keyFile = (0, node_path_1.join)((0, node_os_1.tmpdir)(), `address-canary-${(0, node_crypto_1.randomUUID)()}.json`);
                const saved = {
                    CI: process.env.CI,
                    NORTH_STAR_CONNECTOR_DEMO: process.env.NORTH_STAR_CONNECTOR_DEMO,
                    NORTH_STAR_GOOGLE_MAPS_TERMS: process.env.NORTH_STAR_GOOGLE_MAPS_TERMS,
                    NORTH_STAR_CONNECTOR_KEY_FILE: process.env.NORTH_STAR_CONNECTOR_KEY_FILE,
                };
                const output = [];
                const streams = [process.stdout, process.stderr];
                const writers = streams.map((stream) => stream.write);
                const capture = () => streams.forEach((stream, index) => {
                    stream.write = function (chunk, ...rest) {
                        output.push(String(chunk));
                        return writers[index].call(this, chunk, ...rest);
                    };
                });
                const requests = [];
                let failing = false;
                const fetch = t.mock.method(globalThis, 'fetch', async (input, init) => {
                    const url = String(input);
                    requests.push(url + ' ' + JSON.stringify(init?.headers ?? {}));
                    if (failing)
                        throw new TypeError('fetch failed: ' +
                            url +
                            ' ' +
                            JSON.stringify(init?.headers ?? {}));
                    const body = url.includes('autocomplete')
                        ? {
                            suggestions: [
                                {
                                    placePrediction: {
                                        placeId: 'canaryPlace',
                                        text: { text: '10 Canary Row' },
                                    },
                                },
                            ],
                        }
                        : {
                            status: 'OK',
                            results: [
                                {
                                    geometry: {
                                        location: { lat: 53.5461245, lng: -113.4938229 },
                                        location_type: 'ROOFTOP',
                                    },
                                },
                            ],
                        };
                    return new Response(JSON.stringify(body), {
                        status: 200,
                        headers: { 'content-type': 'application/json' },
                    });
                });
                capture();
                try {
                    delete process.env.CI;
                    process.env.NORTH_STAR_CONNECTOR_DEMO = '1';
                    process.env.NORTH_STAR_GOOGLE_MAPS_TERMS = 'non-eea';
                    const google = (await configure(agent_world_js_1.COMPANY, 'canary', {
                        provider: 'google',
                        calls: 50,
                        budgetMicros: 1000000,
                    }));
                    await (0, promises_1.writeFile)(keyFile, JSON.stringify([
                        {
                            tenantId,
                            environmentId,
                            companyId: agent_world_js_1.COMPANY,
                            installationId: google,
                            account: 'canary',
                            purpose: 'maps',
                            key: canary,
                        },
                    ]), { mode: 0o600 });
                    await (0, promises_1.chmod)(keyFile, 0o600);
                    process.env.NORTH_STAR_CONNECTOR_KEY_FILE = keyFile;
                    const item = await newItem('Canary site');
                    const offered = await suggest(agent_world_js_1.COMPANY, item.recordId);
                    failing = true;
                    const refused = await suggest(agent_world_js_1.COMPANY, item.recordId).then(() => strict_1.default.fail('the failed provider call resolved'), (error) => error);
                    failing = false;
                    const leaked = (text) => text.includes(canary);
                    strict_1.default.ok(refused instanceof address_provider_js_1.AddressProviderError &&
                        !leaked(String(refused) +
                            String(refused.stack) +
                            JSON.stringify(refused)), 'a provider error carried the canary key');
                    await drain();
                    await save(item, 'Canary site', {
                        companyId: agent_world_js_1.COMPANY,
                        installationId: google,
                    });
                    strict_1.default.equal(await work(), true);
                    const map = await pin('manager', item.recordId);
                    strict_1.default.equal(map.status, 'ready', JSON.stringify(map));
                    strict_1.default.ok(map.status === 'ready' && map.image === null);
                    const session = new session_js_1.OperationsAgentSession({
                        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                        runtime: app.runtime,
                        companyId: agent_world_js_1.COMPANY,
                        personHeaders: { cookie: 'northstar-demo-actor=manager' },
                        approve: () => Promise.resolve(true),
                    });
                    const tool = await session.call('erp_query', {
                        queryId: 'northstar.app:query.item_get',
                        arguments: { recordId: item.recordId },
                        selection: [ITEM_FIELD],
                    });
                    strict_1.default.equal(tool.isError, false, JSON.stringify(tool.content));
                    // The key did reach the provider, and only the provider.
                    strict_1.default.ok(requests.some(leaked));
                    strict_1.default.ok(!leaked(JSON.stringify(offered) + JSON.stringify(map)), 'a suggestion or map carried the canary key');
                    strict_1.default.ok(!leaked(JSON.stringify(tool)), 'the assistant tool result carried the canary key');
                    const hex = Buffer.from(canary).toString('hex');
                    const tables = await pool.query("SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables WHERE schemaname IN ('platform','north_star_module','north_star_internal')");
                    const rows = [];
                    for (const { name } of tables.rows) {
                        const found = await pool.query(`SELECT count(*)::int AS n FROM ${name} AS t WHERE strpos(t::text, $1) > 0 OR strpos(t::text, $2) > 0`, [canary, hex]);
                        if (found.rows[0].n)
                            rows.push(name);
                    }
                    strict_1.default.deepEqual(rows, [], 'a persisted row carried the canary key');
                    strict_1.default.ok(!output.some(leaked), 'process output carried the canary key');
                }
                finally {
                    streams.forEach((stream, index) => {
                        stream.write = writers[index];
                    });
                    fetch.mock.restore();
                    for (const [name, previous] of Object.entries(saved)) {
                        if (previous === undefined)
                            delete process.env[name];
                        else
                            process.env[name] = previous;
                    }
                    await (0, promises_1.rm)(keyFile, { force: true });
                    await restoreDispatch();
                }
            });
        }
        finally {
            await runtimePool.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
