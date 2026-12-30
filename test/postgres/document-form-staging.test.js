"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FORM_STAGING_TEST = void 0;
// postgres-suite: postgres-261 (estimate 387 s)
// FILES-STAGING slice 1: files added on an unsaved create or edit form are staged for
// their uploader alone and claimed by the record's own write at Save
// (docs/design-notes/FILES-STAGING.md §5 items 1-6). Each subtest isolates one claim and
// states its own failure message, so each expected-red control kills one subtest.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
exports.FORM_STAGING_TEST = 'form stages are private, bounded and claimed only by their own record write';
const ENTITY = 'northstar.app:entity.custom_equipment';
const FIELD = 'northstar.app:field.custom_equipment_photos';
const CATEGORY = 'northstar.app:category.custom_equipment_photo';
const POLICY = 'form-staging/v1';
const X = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const MiB = 1024 * 1024;
// The role that owns the migrations and so the SECURITY DEFINER functions.
const DEFINER_OWNER = 'postgres';
const equipmentChange = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Equipment',
            companyOwnership: 'entityOwned',
            fields: [{ type: 'text', label: 'Name', required: true }],
        },
        {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            entityId: ENTITY,
            fieldId: FIELD,
            label: 'Photos',
            type: 'files',
            maxCount: 4,
            required: false,
            allowedCategoryIds: [CATEGORY],
        },
        {
            kind: 'addUploadCategory',
            schemaVersion: 'northstar.document-category/v1',
            entityId: ENTITY,
            fieldId: FIELD,
            categoryId: CATEGORY,
            label: 'Photo',
            contentTypes: ['image/png', 'image/jpeg'],
            maxBytes: 20 * MiB,
            maxCount: 4,
            required: false,
            retentionClass: 'northstar.documents:retention.manual',
            visibility: 'internal',
            documentExpiryDate: null,
        },
    ],
};
const sha = (bytes) => (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
const bytes = (size) => (0, node_crypto_1.randomBytes)(size);
const refusedRepeat = (error) => strict_1.default.fail(`a repeated claim was refused: ${error.message}`);
const hint = (key) => (error) => error.hint === key;
(0, node_test_1.default)(exports.FORM_STAGING_TEST, { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('document-form-staging', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const first = { databaseUrl, tenantSlug: 'form-staging' };
        const second = { databaseUrl, tenantSlug: 'form-staging-other' };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...first,
            port: 0,
            documentDemoScanner: true,
        });
        const other = await (0, composition_root_js_1.startComposedApplication)({
            ...second,
            port: 0,
            documentDemoScanner: true,
        });
        const customizations = [];
        for (const options of [first, second]) {
            const opened = await (0, composition_root_js_1.openCustomizeService)(options);
            customizations.push(opened);
            const draft = await opened.service.draft(equipmentChange, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
        }
        try {
            const T1 = app.runtime.identity;
            const T2 = other.runtime.identity;
            const A = app.runtime.identity.principalId;
            const storageOf = async (tenant) => (await pool.query(`SELECT value FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities') value
                WHERE value->>'entityId' = $3`, [tenant.tenantId, tenant.environmentId, ENTITY])).rows[0].value;
            const releaseOf = async (tenant) => (await pool.query('SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [tenant.tenantId, tenant.environmentId])).rows[0].release_id;
            // Principals: B is a colleague with A's roles; C may create and view but not
            // attach; D and E fill the form pool. A also holds T1's roles in T2.
            const roleOf = async (tenant, principal) => (await pool.query('SELECT role_id FROM platform.current_policy_memberships WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)', [tenant.tenantId, tenant.environmentId, principal])).rows.map((row) => row.role_id);
            const member = async (tenant, principal, roles) => {
                for (const role of roles)
                    await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4)`, [tenant.tenantId, tenant.environmentId, principal, role]);
            };
            const rolesA = await roleOf(T1, A);
            const [B, C, D, E] = [
                (0, node_crypto_1.randomUUID)(),
                (0, node_crypto_1.randomUUID)(),
                (0, node_crypto_1.randomUUID)(),
                (0, node_crypto_1.randomUUID)(),
            ];
            for (const principal of [B, D, E])
                await member(T1, principal, rolesA);
            const noAttach = (0, node_crypto_1.randomUUID)();
            await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'form-staging-no-attach')`, [T1.tenantId, T1.environmentId, noAttach]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT ON (permission_id) tenant_id,environment_id,$3::uuid,permission_id,resource_id
             FROM platform.current_policy_permission_grants
            WHERE (tenant_id,environment_id)=($1,$2) AND role_id = ANY($4::uuid[]) AND revoked_at IS NULL
              AND permission_id NOT LIKE '%:permission.document_attach_%'`, [T1.tenantId, T1.environmentId, noAttach, rolesA]);
            await member(T1, C, [noAttach]);
            await member(T2, A, await roleOf(T2, other.runtime.identity.principalId));
            // A second company Y.
            const Y = (0, node_crypto_1.randomUUID)();
            await (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database)).invoke('legal_entity_create', {
                recordId: Y,
                values: {
                    'northstar.app:field.legal_entity_code': 'FILES-Y',
                    'northstar.app:field.legal_entity_name': 'Files Y',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            const storage1 = await storageOf(T1);
            // A record row written as the record writer writes it: same transaction as the claim.
            const insertRecord = async (client, tenant, storage, recordId, company = X, archived = false) => {
                const name = storage.columns.find((column) => column.fieldContract.fieldId ===
                    'northstar.app:field.custom_equipment_name').physicalName;
                await client.query(`INSERT INTO north_star_module.${storage.physicalTableName}
               (tenant_id,environment_id,${storage.legalEntity.column},${storage.recordIdentity.column},
                ${name},${storage.optimisticRevision.column},${storage.archive.archivedAtColumn})
             VALUES ($1,$2,$3,$4,'Excavator 20t',1,${archived ? 'clock_timestamp()' : 'NULL'})`, [tenant.tenantId, tenant.environmentId, company, recordId]);
            };
            const context = async (client, tenant, principal, role = 'north_star_runtime') => {
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
               set_config('north_star.principal_id',$3,true)`, [tenant.tenantId, tenant.environmentId, principal]);
                await client.query(`SET LOCAL ROLE ${role}`);
            };
            const transaction = async (run) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    const result = await run(client);
                    await client.query('COMMIT');
                    return result;
                }
                catch (error) {
                    await client.query('ROLLBACK');
                    throw error;
                }
                finally {
                    client.release();
                }
            };
            const as = (principal, run, tenant = T1) => transaction(async (client) => {
                await context(client, tenant, principal);
                return run(client);
            });
            const record = async (company = X, tenant = T1, archived = false, recordId = (0, node_crypto_1.randomUUID)()) => {
                const storage = tenant === T1 ? storage1 : await storageOf(tenant);
                await transaction((client) => insertRecord(client, tenant, storage, recordId, company, archived));
                return recordId;
            };
            const stage = async (principal, kind, recordId, payload, options = {}) => {
                const upload = options.upload ?? (0, node_crypto_1.randomUUID)();
                const tenant = options.tenant ?? T1;
                await as(principal, async (client) => {
                    if (options.lockTimeout === true)
                        await client.query("SET LOCAL lock_timeout = '2s'");
                    return client.query('SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,$10)', [
                        options.scope ?? X,
                        ENTITY,
                        recordId,
                        upload,
                        options.field ?? FIELD,
                        CATEGORY,
                        'photo.png',
                        'image/png',
                        payload,
                        kind,
                    ]);
                }, tenant);
                return { upload, digest: sha(payload), principal, tenant };
            };
            const scan = (staged, clean = true, policy = POLICY) => transaction(async (client) => {
                await client.query('SET LOCAL ROLE north_star_document_scanner');
                await client.query('SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,$7)', [
                    staged.tenant.tenantId,
                    staged.tenant.environmentId,
                    staged.principal,
                    staged.upload,
                    staged.digest,
                    policy,
                    clean,
                ]);
            });
            const staged = async (principal, kind, recordId, options = {}) => {
                const result = await stage(principal, kind, recordId, bytes(options.size ?? 64), options);
                await scan(result);
                return result;
            };
            const claimsOf = (stages, field = FIELD) => JSON.stringify(stages.map((s) => ({ fieldId: field, stageId: s.upload })));
            // The record write: for a create the row is inserted in the same transaction.
            const save = (principal, operation, recordId, claims, options = {}) => transaction(async (client) => {
                const tenant = options.tenant ?? T1;
                if (operation === 'create')
                    await insertRecord(client, tenant, tenant === T1 ? storage1 : await storageOf(tenant), recordId, options.company ?? X);
                await context(client, tenant, principal);
                const released = await client.query('SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [tenant.tenantId, tenant.environmentId]);
                return (await client.query('SELECT platform.apply_form_documents($1,$2,$3,$4,$5,$6,$7) AS receipts', [
                    ENTITY,
                    recordId,
                    operation,
                    options.removals ?? '[]',
                    claims,
                    options.release ?? released.rows[0].release_id,
                    options.policy ?? POLICY,
                ])).rows[0].receipts;
            });
            const versions = async (recordId, tenant = T1) => Number((await pool.query('SELECT count(*) FROM platform.document_versions WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)', [tenant.tenantId, tenant.environmentId, recordId])).rows[0].count);
            const recordExists = async (recordId) => (await pool.query(`SELECT FROM north_star_module.${storage1.physicalTableName} WHERE ${storage1.recordIdentity.column}=$1`, [recordId])).rowCount === 1;
            const stageRow = async (upload, tenant = T1) => (await pool.query(`SELECT stage_kind,retired_at,byte_length,expires_at,clock_timestamp() AS now FROM platform.document_upload_staging
                WHERE (tenant_id,environment_id,upload_id)=($1,$2,$3)`, [tenant.tenantId, tenant.environmentId, upload])).rows[0];
            const live = async (upload, tenant = T1) => {
                const row = await stageRow(upload, tenant);
                return row !== undefined && row.retired_at === null;
            };
            // Tests share one tenant: retire every live form stage before a cap test.
            const clearFormStages = () => pool.query(`UPDATE platform.document_upload_staging SET bytes=NULL, retired_at=clock_timestamp()
              WHERE retired_at IS NULL AND stage_kind <> 'attach'`);
            const clearAllStages = () => pool.query(`UPDATE platform.document_upload_staging SET bytes=NULL, retired_at=clock_timestamp()
              WHERE retired_at IS NULL`);
            const unstage = (principal, upload, lockTimeout = false) => as(principal, async (client) => {
                if (lockTimeout)
                    await client.query("SET LOCAL lock_timeout = '2s'");
                return client.query('SELECT platform.unstage_document_upload($1)', [
                    upload,
                ]);
            });
            const publish = (staged, revision) => as(staged.principal, async (client) => client.query('SELECT platform.publish_document_upload($1,$2,$3,$4,$5,NULL,NULL) AS metadata', [
                staged.upload,
                staged.digest,
                POLICY,
                await releaseOf(T1),
                revision,
            ]));
            await t.test('a create Save claims its own clean stages onto the new record, once', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const photos = [
                    await staged(A, 'formCreate', recordId),
                    await staged(A, 'formCreate', recordId),
                ];
                strict_1.default.equal((await stageRow(photos[0].upload)).stage_kind, 'formCreate');
                const receipts = await save(A, 'create', recordId, claimsOf(photos));
                strict_1.default.equal(receipts.length, 2);
                strict_1.default.equal(await versions(recordId), 2);
                strict_1.default.equal(await live(photos[0].upload), false, 'claimed stage stays live');
                const audit = await pool.query(`SELECT a.operation_id FROM platform.document_attachment_audit a
                 JOIN platform.document_versions v USING (tenant_id,environment_id,link_id) WHERE v.record_id=$1`, [recordId]);
                strict_1.default.deepEqual(audit.rows.map((row) => row.operation_id), [
                    'northstar.app:operation.document_attach_custom_equipment',
                    'northstar.app:operation.document_attach_custom_equipment',
                ]);
                const listed = await as(A, (client) => client.query('SELECT * FROM platform.list_document_versions($1,$2,$3,NULL,10)', [X, ENTITY, recordId]));
                strict_1.default.equal(listed.rows.length, 2);
            });
            await t.test('another person in the same company cannot claim my stage', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const mine = await staged(A, 'formCreate', recordId);
                await strict_1.default.rejects(save(B, 'create', recordId, claimsOf([mine])), hint('FILES_STAGE_GONE'), 'a colleague claimed my stage');
                strict_1.default.equal(await recordExists(recordId), false);
                strict_1.default.equal(await versions(recordId), 0);
                strict_1.default.equal(await live(mine.upload), true);
                await save(A, 'create', recordId, claimsOf([mine]));
                strict_1.default.equal(await versions(recordId), 1);
            });
            await t.test('a stage for one company never attaches to a record of another', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const inX = await staged(A, 'formCreate', recordId, { scope: X });
                await strict_1.default.rejects(save(A, 'create', recordId, claimsOf([inX]), { company: Y }), hint('FILES_WRONG_COMPANY'), 'a company X stage attached to a company Y record');
                strict_1.default.equal(await recordExists(recordId), false);
                strict_1.default.equal(await versions(recordId), 0);
            });
            await t.test('another tenant never sees or claims my stage', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await record(X, T1, false, recordId);
                await record(X, T2, false, recordId);
                // Same fence and epoch in both tenants, so only the stage lookup's tenant
                // term stands between T2 and the T1 stage.
                const authority = async (tenant) => (await pool.query(`SELECT p.fence::text AS fence, coalesce(e.policy_version, 0)::text AS epoch
                     FROM platform.active_release_pointers p LEFT JOIN platform.current_policy_epochs e
                    USING (tenant_id, environment_id) WHERE (p.tenant_id, p.environment_id) = ($1, $2)`, [tenant.tenantId, tenant.environmentId])).rows[0];
                const [one, two] = [await authority(T1), await authority(T2)];
                await pool.query('UPDATE platform.current_policy_epochs SET policy_version = $3 WHERE (tenant_id,environment_id)=($1,$2)', [T2.tenantId, T2.environmentId, one.epoch]);
                strict_1.default.equal(two.fence, one.fence, 'the two tenants have different fences');
                const mine = await staged(A, 'formEdit', recordId);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([mine]), { tenant: T2 }), hint('FILES_STAGE_GONE'), 'T2 claimed a T1 stage');
                await strict_1.default.rejects(as(A, (client) => client.query('SELECT platform.unstage_document_upload($1)', [
                    mine.upload,
                ]), T2), hint('FILES_STAGE_GONE'));
                strict_1.default.equal(await versions(recordId, T2), 0);
                strict_1.default.equal(await live(mine.upload), true);
            });
            await t.test('one stage becomes at most one attachment', async () => {
                const recordId = await record();
                const photo = await staged(A, 'formEdit', recordId);
                const twice = claimsOf([photo, photo]);
                const receipts = await save(A, 'update', recordId, twice).catch(refusedRepeat);
                strict_1.default.equal(receipts.length, 2);
                strict_1.default.equal(receipts[0].linkId, receipts[1].linkId);
                const replay = await save(A, 'update', recordId, claimsOf([photo])).catch(refusedRepeat);
                strict_1.default.equal(replay[0].linkId, receipts[0].linkId, 'a replayed Save was refused');
                strict_1.default.equal(await versions(recordId), 1);
            });
            await t.test('only clean bytes under the current scanner policy attach', async () => {
                const recordId = await record();
                const rejectedBytes = bytes(64);
                const rejected = await stage(A, 'formEdit', recordId, rejectedBytes);
                await scan(rejected, false);
                await strict_1.default.rejects(stage(A, 'formEdit', recordId, rejectedBytes, {
                    upload: rejected.upload,
                }), hint('FILES_SCAN_REJECTED'));
                const unscanned = await stage(A, 'formEdit', recordId, bytes(64));
                const old = await stage(A, 'formEdit', recordId, bytes(64));
                await scan(old, true, 'form-staging/old');
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([rejected])), hint('FILES_SCAN_REJECTED'));
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([unscanned])), hint('FILES_STAGE_STALE'));
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([old])), hint('FILES_STAGE_STALE'), 'a verdict under an older scanner policy attached');
                strict_1.default.equal(await versions(recordId), 0);
            });
            await t.test('a person without attach authority cannot attach at Save', async () => {
                const recordId = await record();
                const theirs = await stage(A, 'formEdit', recordId, bytes(64));
                await scan(theirs);
                // C may create and view the record type but holds no attach permission.
                await strict_1.default.rejects(stage(C, 'formEdit', recordId, bytes(64)), hint('FILES_FIELD_UNAVAILABLE'));
                await pool.query('UPDATE platform.document_upload_staging SET principal_id=$1 WHERE upload_id=$2', [C, theirs.upload]);
                await strict_1.default.rejects(save(C, 'update', recordId, claimsOf([theirs])), (error) => error.code === 'D0404' &&
                    hint('FILES_FIELD_UNAVAILABLE')(error), 'a person without attach authority attached a file');
                strict_1.default.equal(await versions(recordId), 0);
            });
            await t.test('stale authority refuses the claim', async () => {
                const recordId = await record();
                const photo = await staged(A, 'formEdit', recordId);
                await pool.query('UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE (tenant_id,environment_id)=($1,$2)', [T1.tenantId, T1.environmentId]);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([photo])), hint('FILES_STAGE_STALE'), 'a stage from an older policy epoch attached');
                strict_1.default.equal(await versions(recordId), 0);
            });
            await t.test('a create-form stage never names an existing record', async () => {
                const inY = await record(Y);
                await strict_1.default.rejects(stage(A, 'formCreate', inY, bytes(64), { scope: X }), hint('FILES_FIELD_UNAVAILABLE'), 'a create-form stage named a record of another company');
                const archived = await record(X, T1, true);
                await strict_1.default.rejects(stage(A, 'formCreate', archived, bytes(64)), hint('FILES_FIELD_UNAVAILABLE'), 'a create-form stage named an archived record');
            });
            await t.test('a claim of the wrong field never attaches', async () => {
                const recordId = await record();
                const photo = await staged(A, 'formEdit', recordId);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([photo], 'northstar.app:field.custom_equipment_other')), hint('FILES_STAGE_GONE'), 'a stage attached under another field');
                strict_1.default.equal(await versions(recordId), 0);
            });
            await t.test('a claim of the wrong kind never attaches', async () => {
                const recordId = await record();
                const detail = await staged(A, 'attach', recordId);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([detail])), hint('FILES_STAGE_GONE'), 'a detail-page stage was claimed by a form Save');
                const created = (0, node_crypto_1.randomUUID)();
                const forCreate = await staged(A, 'formCreate', created);
                await record(X, T1, false, created);
                await strict_1.default.rejects(save(A, 'update', created, claimsOf([forCreate])), hint('FILES_STAGE_GONE'), 'a create-form stage was claimed by an update');
                // A generated (PDF) stage has no field: offered as a claim it is unknown.
                const generated = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.document_upload_staging(tenant_id,environment_id,upload_id,principal_id,owner_scope,
                 entity_id,record_id,file_name,content_type,digest,bytes,generated_source,scan_clean,scan_digest,scan_policy,
                 authority_fence,authority_policy_version)
               SELECT $1,$2,$3,$4,$5,$6,$7,'issued.pdf','application/pdf',encode(sha256(b),'hex'),b,'{"inputDigest":"x"}',
                 true,encode(sha256(b),'hex'),$8,p.fence,coalesce(e.policy_version,0)
                 FROM (SELECT '\\x255044462d'::bytea AS b) x, platform.active_release_pointers p
                 LEFT JOIN platform.current_policy_epochs e USING (tenant_id,environment_id)
                WHERE (p.tenant_id,p.environment_id)=($1,$2)`, [
                    T1.tenantId,
                    T1.environmentId,
                    generated,
                    A,
                    X,
                    ENTITY,
                    recordId,
                    POLICY,
                ]);
                await strict_1.default.rejects(save(A, 'update', recordId, JSON.stringify([{ fieldId: FIELD, stageId: generated }])), hint('FILES_STAGE_GONE'), 'a generated stage was claimed by a form Save');
                strict_1.default.equal(await versions(recordId), 0);
                strict_1.default.equal(await versions(created), 0);
            });
            await t.test('unstage touches only my own live stage', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const mine = await staged(A, 'formCreate', recordId);
                await strict_1.default.rejects(as(B, (client) => client.query('SELECT platform.unstage_document_upload($1)', [
                    mine.upload,
                ])), hint('FILES_STAGE_GONE'), 'a colleague unstaged my file');
                strict_1.default.equal(await live(mine.upload), true, 'a colleague unstaged my file');
                await as(A, (client) => client.query('SELECT platform.unstage_document_upload($1)', [
                    mine.upload,
                ]));
                strict_1.default.equal(await live(mine.upload), false);
                await as(A, (client) => client.query('SELECT platform.unstage_document_upload($1)', [
                    mine.upload,
                ]));
                const detailRecord = await record();
                const detail = await staged(A, 'attach', detailRecord);
                await strict_1.default.rejects(as(A, (client) => client.query('SELECT platform.unstage_document_upload($1)', [
                    detail.upload,
                ])), hint('FILES_STAGE_GONE'));
            });
            // Of the 40 MiB tenant cap, form stages stop at 12 MiB of their own, and at 20 MiB
            // counted together with every other stage (staff attach stages included).
            await t.test('forms full: a 20 MiB staff upload still succeeds', async () => {
                await clearAllStages();
                const recordId = await record();
                await staged(A, 'formEdit', recordId, { size: 10 * MiB });
                await staged(B, 'formEdit', recordId, { size: 2 * MiB });
                await strict_1.default.rejects(stage(D, 'formEdit', recordId, bytes(MiB)), hint('FILES_STAGING_FULL'), 'form stages grew past the 12 MiB form pool');
                const detail = await stage(A, 'attach', recordId, bytes(20 * MiB));
                await scan(detail);
                const published = await publish(detail, 1);
                strict_1.default.ok(published.rows[0].metadata.linkId);
                await clearAllStages();
            });
            await t.test('customer uploads and forms together: a 2 MiB staff upload succeeds', async () => {
                await clearAllStages();
                const recordId = await record();
                // Customer (contact) stages are plain attach stages of another principal.
                const contact = await pool.query(`INSERT INTO platform.document_upload_staging(tenant_id,environment_id,upload_id,principal_id,owner_scope,
                 entity_id,record_id,field_id,category_id,file_name,content_type,digest,bytes)
               SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),$3,$4,$5,$6,$7,'contact.png','image/png',
                 encode(sha256(b),'hex'),b FROM (SELECT decode(repeat('00',$8::int),'hex') AS b) x RETURNING upload_id`, [
                    T1.tenantId,
                    T1.environmentId,
                    X,
                    ENTITY,
                    recordId,
                    FIELD,
                    CATEGORY,
                    18 * MiB,
                ]);
                strict_1.default.equal(contact.rowCount, 1);
                await staged(D, 'formEdit', recordId, { size: 2 * MiB });
                await strict_1.default.rejects(stage(E, 'formEdit', recordId, bytes(MiB)), hint('FILES_STAGING_FULL'), 'form stages and customer uploads grew past their shared 20 MiB');
                const detail = await stage(A, 'attach', recordId, bytes(2 * MiB));
                await scan(detail);
                const published = await publish(detail, 1);
                strict_1.default.ok(published.rows[0].metadata.linkId);
                // A 20 MiB staff upload still stages: the 20 MiB share limits form stages only.
                await stage(A, 'attach', recordId, bytes(20 * MiB));
                await clearAllStages();
            });
            await t.test('a running scan never stalls the reload rule or unstage', async () => {
                await clearFormStages();
                const old = await staged(A, 'formCreate', (0, node_crypto_1.randomUUID)());
                // A scan keeps its stage row locked; hold it the way the scanner does.
                const scanning = await pool.connect();
                try {
                    await scanning.query('BEGIN');
                    await scanning.query('SELECT FROM platform.document_upload_staging WHERE upload_id=$1 FOR UPDATE', [old.upload]);
                    await stage(A, 'formCreate', (0, node_crypto_1.randomUUID)(), bytes(64), {
                        lockTimeout: true,
                    }).catch((error) => strict_1.default.fail(`the reload rule waited on a stage held by a scan: ${error.message}`));
                    strict_1.default.equal(await live(old.upload), true, 'a stage held by a scan was retired');
                    await strict_1.default.rejects(unstage(A, old.upload, true), (error) => hint('FILES_BUSY')(error) &&
                        error.message ===
                            'This file is still being checked. Try again in a moment.', 'unstage waited on a stage held by a scan');
                }
                finally {
                    await scanning.query('ROLLBACK');
                    scanning.release();
                }
                await unstage(A, old.upload);
                strict_1.default.equal(await live(old.upload), false);
                await clearFormStages();
            });
            await t.test('the detail-page publish refuses a missing record revision', async () => {
                const recordId = await record();
                const detail = await staged(A, 'attach', recordId);
                await strict_1.default.rejects(publish(detail, null), (error) => error.code === 'D0409' &&
                    error.message === 'The document record changed.', 'a publish without a record revision attached');
                strict_1.default.equal(await versions(recordId), 0);
                await publish(detail, 1);
                strict_1.default.equal(await versions(recordId), 1);
            });
            await t.test('the scanner refuses a create-form stage whose record now exists', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const waiting = await stage(A, 'formCreate', recordId, bytes(64));
                await record(Y, T1, false, recordId);
                await strict_1.default.rejects(scan(waiting), (error) => error.code === 'D0409', 'a scan accepted a create-form stage whose record exists in another company');
            });
            await t.test('a retried create-form stage refuses once its record exists', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const payload = bytes(64);
                const waiting = await stage(A, 'formCreate', recordId, payload);
                await record(Y, T1, false, recordId);
                await strict_1.default.rejects(stage(A, 'formCreate', recordId, payload, {
                    upload: waiting.upload,
                }), hint('FILES_STAGE_GONE'), 'a retried create-form stage named a record of another company');
            });
            await t.test('a file over the per-person cap gets its own sentence', async () => {
                await clearFormStages();
                const recordId = (0, node_crypto_1.randomUUID)();
                await strict_1.default.rejects(stage(A, 'formCreate', recordId, bytes(12_000_000)), (error) => hint('FILES_STAGE_TOO_BIG')(error) &&
                    error.message ===
                        'Too large to add before saving. Save first, then add it on the record.');
                await staged(A, 'formCreate', recordId, { size: 6 * MiB });
                await strict_1.default.rejects(stage(A, 'formCreate', recordId, bytes(6 * MiB)), hint('FILES_MY_STAGING_FULL'));
                await clearFormStages();
            });
            await t.test("staging for a new create-form record frees that person's older unclaimed stages", async () => {
                await clearFormStages();
                const editRecord = await record();
                const edit = await staged(A, 'formEdit', editRecord, {
                    size: 2 * MiB,
                });
                const before = (0, node_crypto_1.randomUUID)();
                const old = [
                    await staged(A, 'formCreate', before, { size: 3 * MiB }),
                    await staged(A, 'formCreate', before, { size: 3 * MiB }),
                ];
                const colleague = await staged(B, 'formCreate', (0, node_crypto_1.randomUUID)(), {
                    size: MiB,
                });
                await strict_1.default.rejects(stage(A, 'formCreate', before, bytes(3 * MiB)), hint('FILES_MY_STAGING_FULL'));
                // A reload renders a fresh record id: the third photo stages there.
                const reloaded = (0, node_crypto_1.randomUUID)();
                const third = await staged(A, 'formCreate', reloaded, {
                    size: 3 * MiB,
                });
                strict_1.default.equal(await live(old[0].upload), false);
                strict_1.default.equal(await live(old[1].upload), false);
                strict_1.default.equal(await live(third.upload), true);
                strict_1.default.equal(await live(colleague.upload), true, "another person's stage was retired");
                strict_1.default.equal(await live(edit.upload), true, 'an edit-form stage was retired');
                await strict_1.default.rejects(save(A, 'create', before, claimsOf(old)), hint('FILES_STAGE_GONE'));
                await clearFormStages();
            });
            await t.test('form stages expire after two hours and expiry never touches a published file', async () => {
                await clearFormStages();
                const recordId = (0, node_crypto_1.randomUUID)();
                const kept = await staged(A, 'formCreate', recordId);
                const waitingBytes = bytes(64);
                const waiting = await stage(A, 'formCreate', recordId, waitingBytes);
                await scan(waiting);
                const row = (await stageRow(waiting.upload));
                const lifetime = row.expires_at.getTime() - row.now.getTime();
                strict_1.default.ok(lifetime > 119 * 60_000 && lifetime <= 120 * 60_000, `form stage lifetime ${String(lifetime)} ms`);
                const detailRecord = await record();
                const detail = await stage(A, 'attach', detailRecord, bytes(64));
                const detailRow = (await stageRow(detail.upload));
                strict_1.default.ok(detailRow.expires_at.getTime() - detailRow.now.getTime() >
                    23 * 3_600_000);
                const [receipt] = await save(A, 'create', recordId, claimsOf([kept]));
                // The clock is injected by moving expiry, never by waiting.
                await pool.query(`UPDATE platform.document_upload_staging SET expires_at = clock_timestamp() - interval '1 second'
                WHERE upload_id = ANY($1::uuid[])`, [[kept.upload, waiting.upload]]);
                await stage(A, 'formEdit', detailRecord, bytes(64));
                strict_1.default.equal(await live(waiting.upload), false);
                await strict_1.default.rejects(stage(A, 'formCreate', recordId, waitingBytes, {
                    upload: waiting.upload,
                }), hint('FILES_STAGE_GONE'));
                strict_1.default.equal((await stageRow(waiting.upload)).byte_length, 0);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([waiting])), hint('FILES_STAGE_GONE'));
                const read = await as(A, (client) => client.query('SELECT metadata, bytes FROM platform.read_document_version($1,$2,$3,$4,$5)', [
                    X,
                    ENTITY,
                    recordId,
                    receipt.linkId,
                    receipt.versionId,
                ]));
                strict_1.default.equal(read.rows.length, 1);
                strict_1.default.equal(await versions(recordId), 1);
                await clearFormStages();
            });
            await t.test('retries replay one stage and a reused key with another kind is refused', async () => {
                await clearFormStages();
                const recordId = await record();
                const payload = bytes(64);
                const upload = (0, node_crypto_1.randomUUID)();
                await stage(A, 'formEdit', recordId, payload, { upload });
                await stage(A, 'formEdit', recordId, payload, { upload });
                const count = await pool.query('SELECT FROM platform.document_upload_staging WHERE upload_id=$1', [upload]);
                strict_1.default.equal(count.rowCount, 1);
                await strict_1.default.rejects(stage(A, 'attach', recordId, payload, { upload }), { code: 'D0409' });
                // Unstaging frees the allowance at once.
                const big = await staged(A, 'formEdit', recordId, {
                    size: 9 * MiB,
                });
                await strict_1.default.rejects(stage(A, 'formEdit', recordId, bytes(2 * MiB)), hint('FILES_MY_STAGING_FULL'));
                await as(A, (client) => client.query('SELECT platform.unstage_document_upload($1)', [
                    big.upload,
                ]));
                await staged(A, 'formEdit', recordId, { size: 2 * MiB });
                await clearFormStages();
            });
            await t.test('a non-empty removals list is refused, never ignored', async () => {
                const recordId = await record();
                const photo = await staged(A, 'formEdit', recordId);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([photo]), {
                    removals: JSON.stringify([
                        { fieldId: FIELD, linkId: (0, node_crypto_1.randomUUID)() },
                    ]),
                }), hint('FILES_REMOVE_NOT_YET'));
                strict_1.default.equal(await versions(recordId), 0);
                strict_1.default.equal(await live(photo.upload), true);
            });
            await t.test('a person without the create permission cannot stage for a new record', async () => {
                // F holds A's grants except the permission of the create operation.
                const createPermission = (await pool.query(`SELECT op #>> '{permission,targetId}' AS permission
                   FROM jsonb_array_elements(platform.document_app($1,$2)->'operations') op
                  WHERE op->>'lifecycle' = 'active' AND op->>'tier' = 'o0'
                    AND op #>> '{effect,kind}' = 'createRecordEffect' AND op #>> '{effect,entity,targetId}' = $3`, [T1.tenantId, T1.environmentId, ENTITY])).rows.map((row) => row.permission);
                strict_1.default.equal(createPermission.length, 1, JSON.stringify(createPermission));
                const noCreate = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'form-staging-no-create')`, [T1.tenantId, T1.environmentId, noCreate]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT DISTINCT ON (permission_id) tenant_id,environment_id,$3::uuid,permission_id,resource_id
                 FROM platform.current_policy_permission_grants
                WHERE (tenant_id,environment_id)=($1,$2) AND role_id = ANY($4::uuid[]) AND revoked_at IS NULL
                  AND permission_id <> $5`, [
                    T1.tenantId,
                    T1.environmentId,
                    noCreate,
                    rolesA,
                    createPermission[0],
                ]);
                const F = (0, node_crypto_1.randomUUID)();
                await member(T1, F, [noCreate]);
                // F may still add files to an existing record's edit form.
                await stage(F, 'formEdit', await record(), bytes(64));
                await strict_1.default.rejects(stage(F, 'formCreate', (0, node_crypto_1.randomUUID)(), bytes(64)), hint('FILES_FIELD_UNAVAILABLE'), 'a person without the create permission staged for a new record');
                await clearFormStages();
            });
            await t.test('the definer functions run as a role that bypasses row security, so their own tenant terms isolate', async () => {
                const facts = await pool.query(`SELECT p.proname AS routine, r.rolname AS owner, p.prosecdef AS definer,
                  (r.rolsuper OR r.rolbypassrls OR (r.oid = c.relowner AND NOT c.relforcerowsecurity)) AS bypasses
                 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner,
                      pg_class c WHERE c.oid = 'platform.document_upload_staging'::regclass
                  AND n.nspname = 'platform' AND p.proname IN ('stage_document_upload','publish_document_upload',
                    'apply_form_documents','unstage_document_upload')
                ORDER BY 1`);
                strict_1.default.deepEqual(facts.rows.map((row) => [
                    row.routine,
                    row.owner,
                    row.definer,
                    row.bypasses,
                ]), [
                    ['apply_form_documents', DEFINER_OWNER, true, true],
                    ['publish_document_upload', DEFINER_OWNER, true, true],
                    ['stage_document_upload', DEFINER_OWNER, true, true],
                    ['unstage_document_upload', DEFINER_OWNER, true, true],
                ], 'the definer functions no longer run as the row-security-bypassing owner C3 assumes');
                // The serving login itself has no rights on the staging table: only the
                // definer functions reach it, and only their tenant terms stand in the way.
                const rights = await pool.query(`SELECT has_table_privilege('north_star_runtime','platform.document_upload_staging',
                 'SELECT,INSERT,UPDATE,DELETE') AS any`);
                strict_1.default.equal(rights.rows[0].any, false);
            });
            await t.test('a release activation between stage and Save refuses the claim', async () => {
                const recordId = await record();
                const before = await staged(A, 'formEdit', recordId);
                const oldRelease = await releaseOf(T1);
                const change = await customizations[0].service.draft({
                    kind: 'addField',
                    entity: ENTITY,
                    field: { label: 'Serial number', type: 'text' },
                }, 'visualBuilder');
                strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                await customizations[0].service.approve(change.patchId);
                await customizations[0].service.activate(change.patchId);
                strict_1.default.notEqual(await releaseOf(T1), oldRelease);
                // Activation also advances the policy epoch; give the earlier stage the new
                // epoch so only the release fence stands between it and the Save.
                await pool.query(`UPDATE platform.document_upload_staging SET authority_policy_version =
                 (SELECT coalesce(policy_version, 0) FROM platform.current_policy_epochs
                   WHERE (tenant_id,environment_id)=($1,$2)) WHERE upload_id=$3`, [T1.tenantId, T1.environmentId, before.upload]);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([before])), hint('FILES_STAGE_STALE'), 'a stage from before a release activation attached');
                const after = await staged(A, 'formEdit', recordId);
                await strict_1.default.rejects(save(A, 'update', recordId, claimsOf([after]), {
                    release: oldRelease,
                }), hint('FILES_STAGE_STALE'), 'a Save naming an older release attached');
                strict_1.default.equal(await versions(recordId), 0);
                await save(A, 'update', recordId, claimsOf([after]));
                strict_1.default.equal(await versions(recordId), 1);
            });
            await t.test('the claim and unstage entry points are granted to the serving role only', async () => {
                const grants = await pool.query(`SELECT p.oid::regprocedure::text AS routine,
                  has_function_privilege('north_star_runtime', p.oid, 'EXECUTE') AS runtime,
                  has_function_privilege('north_star_module_runtime', p.oid, 'EXECUTE') AS module,
                  has_function_privilege('north_star_document_scanner', p.oid, 'EXECUTE') AS scanner
                FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
               WHERE n.nspname = 'platform' AND p.proname IN ('apply_form_documents','unstage_document_upload',
                 'stage_document_upload','document_publish_stage','document_record_exists',
                 'document_record_scope','document_create_granted')
               ORDER BY 1`);
                strict_1.default.deepEqual(grants.rows.map((row) => [
                    row.routine,
                    row.runtime,
                    row.module,
                    row.scanner,
                ]), [
                    [
                        'platform.apply_form_documents(text,uuid,text,jsonb,jsonb,uuid,text)',
                        true,
                        false,
                        false,
                    ],
                    [
                        'platform.document_create_granted(text,text)',
                        false,
                        false,
                        false,
                    ],
                    [
                        'platform.document_publish_stage(platform.document_upload_staging,text,text,uuid,bigint,bigint,bigint,bigint,integer,text)',
                        false,
                        false,
                        false,
                    ],
                    [
                        'platform.document_record_exists(uuid,uuid,jsonb,text,uuid)',
                        false,
                        false,
                        false,
                    ],
                    [
                        'platform.document_record_scope(uuid,uuid,jsonb,text,uuid)',
                        false,
                        false,
                        false,
                    ],
                    [
                        'platform.stage_document_upload(text,text,uuid,uuid,text,text,text,text,bytea,jsonb,text)',
                        true,
                        false,
                        false,
                    ],
                    ['platform.unstage_document_upload(uuid)', true, false, false],
                ]);
            });
        }
        finally {
            for (const opened of customizations)
                await opened.close();
            await other.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
