"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-219 (estimate 416 s)
/**
 * ROLE-CHOICES-1: "Opens and downloads files" and "Adds files" on a role held
 * in one company: only on records the same role may read, in that company, and
 * never a shared record's files. The owner seat reads the figures of reports.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const document_company_brand_js_1 = require("../../packages/postgres-provider/src/document-company-brand.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const NS = 'northstar.app:';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(0, node_test_1.default)('the ticks for files open and add files only where the same role reads', { timeout: 900_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('role-choices-files', async (f) => {
        const { pool } = f;
        const { tenantId, environmentId } = f.staff;
        const as = (work) => f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, work);
        const person = await as((view) => Promise.resolve(view.principalId));
        const design = async () => (await pool.query('SELECT platform.document_app($1,$2) AS app', [tenantId, environmentId])).rows[0].app;
        let live = await design();
        const boundary = [
            ['semantic-query-boundary', 'gateway.semantic-query'],
            ['semantic-operation-boundary', 'gateway.semantic-operation'],
            ['legal-entity-read-scope', 'scope.legal-entity'],
        ].map(([permission, resource]) => [
            `northstar.runtime:permission.${permission}`,
            `northstar.runtime:${resource}`,
        ]);
        /** The person holds one role, in `at`, with these reads and ticks. */
        const hold = async (reads, choices, at = customer_link_fixture_js_1.company, alone = true, key = 'files') => {
            if (alone)
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [tenantId, environmentId, person]);
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [tenantId, environmentId, role, `staff-business:${key}:${role}`]);
            const permissions = reads.map((type) => `${NS}permission.${type}_read`);
            const pairs = [
                ...boundary,
                ...live.permissions
                    .filter((one) => permissions.includes(one.permissionId))
                    .map((one) => [one.permissionId, one.resource.targetId]),
                ...(0, index_js_1.roleChoiceGrants)(live, {
                    applicationPermissions: permissions,
                    choices,
                }),
            ];
            for (const [permission, resource] of pairs)
                await pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)', [tenantId, environmentId, role, permission, resource]);
            await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, person, role, at]);
        };
        const documents = f.app.runtime.documents;
        const target = {
            surfaceId: `${NS}surface.${f.local}_detail`,
            recordId: f.job.recordId,
            companyId: customer_link_fixture_js_1.company,
        };
        const list = () => as((view) => documents.list(view, target));
        const open = async () => {
            const [first] = await list();
            let bytes = 0;
            await as((view) => documents.read(view, target, first.linkId, first.versionId, (_, body) => {
                bytes = body.length;
            }));
            return bytes;
        };
        const add = (to = target) => {
            const limit = (0, document_gateway_js_1.documentDeadline)();
            return as((view) => documents.upload(view, to, {
                retryKey: (0, node_crypto_1.randomUUID)(),
                fieldId: null,
                categoryId: null,
                fileName: 'photo.png',
                contentType: 'image/png',
            }, () => Promise.resolve(PIXEL), limit.signal, limit));
        };
        const refused = (work, message) => strict_1.default.rejects(work, (error) => {
            strict_1.default.ok(error instanceof document_gateway_js_1.DocumentRequestError, String(error));
            strict_1.default.deepEqual([error.status, error.message], [404, 'This attachment or record is unavailable.']);
            return true;
        }, message);
        await t.test('without a tick nothing is opened', async () => {
            await hold([f.local], []);
            await refused(list(), 'a role without a tick lists files');
        });
        await t.test('adding stores a photo that can be opened', async () => {
            await hold([f.local], ['addFiles', 'openFiles']);
            const before = (await list()).length;
            await add();
            strict_1.default.equal((await list()).length, before + 1);
        });
        await t.test('opening is not adding', async () => {
            await hold([f.local], ['openFiles']);
            strict_1.default.equal(await open(), PIXEL.length);
            await refused(add(), 'who may open files adds one');
            strict_1.default.equal((await list()).length, 1);
        });
        await t.test('a paper made here is neither made nor opened', async () => {
            // Both ticks, and every record the paper is made from: what is missing
            // is the name of the company on it, and the person is told so.
            await hold([f.local], ['addFiles', 'openFiles']);
            const template = live.documentTemplatePointers[0].templateId;
            await strict_1.default.rejects(as((view) => documents.generate(view, target, template, (0, node_crypto_1.randomUUID)(), new AbortController().signal)), (error) => {
                strict_1.default.ok(error instanceof document_gateway_js_1.DocumentRequestError, String(error));
                strict_1.default.deepEqual([error.status, error.message], [403, document_company_brand_js_1.COMPANY_NAME_NOT_READ]);
                return true;
            });
            const paper = f.publication.versionId;
            strict_1.default.ok(!(await list()).some((one) => one.versionId === paper));
            await refused(as((view) => documents.read(view, target, f.publication.linkId, paper, () => {
                strict_1.default.fail('the paper was opened');
            })), 'a paper made here is opened by its address');
            // What a signed paper asks (the whole way: contract-signatures).
            const held = async (who, more = []) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)", [tenantId, environmentId, who]);
                    return (await client.query(`SELECT north_star_internal.document_sources_held(v.tenant_id,v.environment_id,
                   jsonb_set(v.generated_source,'{queries}',(v.generated_source->'queries')||$2::jsonb),v.release_id,$3::uuid) AS held
                   FROM platform.document_versions v WHERE v.version_id=$1`, [paper, JSON.stringify(more), customer_link_fixture_js_1.company])).rows[0].held;
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            const manager = await f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve(view.principalId));
            strict_1.default.notEqual(manager, person);
            strict_1.default.equal(await held(manager), true, 'the owner lost a paper');
            strict_1.default.equal(await held(person), false, 'a paper is opened by a role');
            strict_1.default.equal(await held(manager, [{ queryId: `${NS}query.gone_list` }]), false, 'a source nobody can name is held');
        });
        await t.test('a type the role does not read stays closed', async () => {
            await hold(['sales_order'], ['addFiles', 'openFiles']);
            await refused(list(), 'files of a type the role may not read');
            await refused(add(), 'a file on a type the role may not read');
            // The read in one role and the tick in another company's role.
            await hold([f.local], []);
            await hold([f.local], ['addFiles', 'openFiles'], (0, node_crypto_1.randomUUID)(), false);
            await refused(list(), 'a tick in another company opens files');
        });
        await t.test('the files of a shared record stay closed', async () => {
            await hold(['party', 'location'], ['addFiles', 'customers', 'locations', 'openFiles']);
            // A location's page reads the location alone, so nothing but the right
            // to its files can refuse; the page of a customer reads what they owe.
            for (const [page, record] of [
                ['location', 'Calgary warehouse'],
                ['party', 'Alpine Office Supply'],
            ])
                await refused(as((view) => documents.list(view, {
                    surfaceId: `${NS}surface.${page}_detail`,
                    recordId: (0, agent_world_js_1.seededId)(record),
                    companyId: null,
                })), `the files of a ${page}`);
        });
        await t.test('who sees only their own work opens no file of a colleague’s, by its address either', async () => {
            // READ-SCOPE-1 with ROLE-CHOICES-1 (BATCH-270).
            const ERRAND = 'custom_errand';
            await f.live({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Errand',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text', required: true }],
                    },
                    {
                        kind: 'addLink',
                        entity: `${NS}entity.${ERRAND}`,
                        target: `${NS}entity.party`,
                        label: 'Technician',
                        required: false,
                    },
                ],
            });
            await f.live({
                kind: 'saveStaffRole',
                role: {
                    roleKey: 'technician',
                    label: 'Technician',
                    applicationPermissions: [`${NS}permission.${ERRAND}_read`],
                    choices: ['addFiles', 'openFiles'],
                },
            });
            await f.live({
                kind: 'declareRoleReads',
                roleKey: 'technician',
                entity: `${NS}entity.${ERRAND}`,
                hiddenFields: [],
                ownBy: `${NS}relation.${ERRAND}_technician`,
            });
            live = await design();
            const party = async (name) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await f.world.invoke('party_create', {
                    recordId,
                    values: {
                        [`${NS}field.party_name`]: name,
                        [`${NS}field.party_number`]: `P-${name.split(' ')[0]}`,
                        [`${NS}field.party_contact_summary`]: 'In person',
                    },
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                const worker = await f.world.invoke('party_role_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [`${NS}field.party_role_kind`]: `${NS}option.worker`,
                        [`${NS}field.party_role_status`]: `${NS}option.active`,
                    },
                    relations: { [`${NS}relation.party_role_party`]: recordId },
                });
                strict_1.default.equal(worker.outcome, 'succeeded', JSON.stringify(worker));
                return recordId;
            };
            const [me, colleague] = [
                await party('Sam Own'),
                await party('Robin Other'),
            ];
            await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,'Sam Own','attended','active') ON CONFLICT DO NOTHING`, [tenantId, environmentId, person, (0, node_crypto_1.randomBytes)(32)]);
            await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
             VALUES($1,$2,$3,$4,$5,$3)`, [tenantId, environmentId, person, `${NS}entity.party`, me]);
            const errand = async (technician) => ({
                surfaceId: `${NS}surface.${ERRAND}_detail`,
                recordId: (await f.world.create(ERRAND, { name: 'Errand' }, { technician })).recordId,
                companyId: customer_link_fixture_js_1.company,
            });
            const [mine, theirs] = [await errand(me), await errand(colleague)];
            // One photo on each, added by somebody who sees them all.
            await hold([ERRAND], ['addFiles', 'openFiles']);
            for (const one of [mine, theirs])
                await add(one);
            const files = (one) => as((view) => documents.list(view, one));
            const [photo] = await files(theirs);
            const [own] = await files(mine);
            strict_1.default.ok(photo && own);
            const read = async (at, file) => {
                let bytes = 0;
                await as((view) => documents.read(view, at, file.linkId, file.versionId, (_, body) => {
                    bytes = body.length;
                }));
                return bytes;
            };
            strict_1.default.equal(await read(theirs, photo), PIXEL.length);
            await hold([ERRAND], ['addFiles', 'openFiles'], customer_link_fixture_js_1.company, true, 'technician');
            strict_1.default.equal((await files(mine)).length, 1);
            strict_1.default.equal(await read(mine, own), PIXEL.length);
            await refused(files(theirs), 'the list of a colleague’s files');
            await refused(read(theirs, photo), 'a colleague’s file');
            await refused(read(mine, photo), 'it, by the address of an own one');
            await refused(add(theirs), 'a file added to a colleague’s work');
            await refused(as((view) => documents.signatureBundle(view, theirs, (0, node_crypto_1.randomUUID)(), [])), 'the signed bundle of a colleague’s work');
        });
        await t.test('the owner seat reads every report’s figures', async () => {
            const { rows } = await pool.query(`SELECT permission || ' ' || resource AS pair
             FROM north_star_internal.staff_report_grants($1::jsonb, '{}', '{}', true)`, [JSON.stringify(live)]);
            const owner = new Set(rows.map((row) => row.pair));
            const wanted = (0, serving_gateways_js_1.releasePolicyBindings)(Buffer.from(JSON.stringify(live)), true).filter(({ permissionId }) => /:permission\.custom_report_field_|:query\./u.test(permissionId));
            strict_1.default.ok(wanted.length > 0);
            for (const { permissionId, resourceId } of wanted)
                strict_1.default.ok(owner.has(`${permissionId} ${resourceId}`), permissionId);
            strict_1.default.ok(![...owner].some((pair) => pair.includes('report_export')));
            // And only the seat: the sync writes to no other role.
            const seat = (0, node_crypto_1.randomUUID)();
            await pool.query("INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, 'staff-owner')", [tenantId, environmentId, seat]);
            await pool.query('SELECT north_star_internal.staff_owner_seat_sync($1, $2)', [tenantId, environmentId]);
            const holders = await pool.query(`SELECT DISTINCT role_id FROM platform.current_policy_permission_grants
            WHERE (tenant_id, environment_id) = ($1, $2)
              AND permission_id = ANY($3) AND role_id NOT IN (
                SELECT role_id FROM platform.current_policy_roles WHERE role_key LIKE 'local-demo%')`, [
                tenantId,
                environmentId,
                wanted.map(({ permissionId }) => permissionId),
            ]);
            strict_1.default.deepEqual(holders.rows.map((row) => row.role_id), [seat]);
        });
    });
});
