"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-311 (estimate 358 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const NS = 'northstar.app:';
const ATTACHMENTS = 'northstar.documents:resource.attachments';
const LINKS = 'northstar.contacts:resource.links';
const COMPANY_NAME = `${NS}field.legal_entity_name`;
/** The platform rights this packet is about; nothing the design declares. */
const documentRight = ([permission]) => permission.startsWith('northstar.documents:') ||
    permission.startsWith('northstar.contacts:') ||
    permission.includes(':permission.document_attach_') ||
    permission.includes(':permission.customer_disclose_');
const disclosure = ([permission]) => permission.includes(':permission.customer_disclose_');
const sorted = (pairs) => [...pairs].sort((x, y) => (x.join(' ') < y.join(' ') ? -1 : 1));
(0, node_test_1.default)('the owner seat alone holds the document and signing rights of the live design', { timeout: 900_000 }, async () => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('owner-document-grants', async (f) => {
        const { pool } = f;
        const { tenantId, environmentId } = f.staff;
        const as = (actor, work) => f.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, work);
        const principalOf = (actor) => as(actor, (view) => Promise.resolve(view.principalId));
        const owner = await principalOf('manager'), colleague = await principalOf('buyer');
        strict_1.default.notEqual(owner, colleague);
        /** `person` holds one role with exactly these grants, nothing else. */
        const holdOnly = async (person, roleKey, grants) => {
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenantId, environmentId, person]);
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [tenantId, environmentId, role, roleKey]);
            for (const [permission, resource] of grants)
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             VALUES($1,$2,$3,$4,$5)`, [tenantId, environmentId, role, permission, resource]);
            await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
           VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`, [tenantId, environmentId, person, role]);
            return role;
        };
        const held = async (role) => sorted((await pool.query(`SELECT ARRAY[permission_id,resource_id] AS pair FROM platform.current_policy_permission_grants
                WHERE (tenant_id,environment_id,role_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenantId, environmentId, role])).rows.map(({ pair }) => pair));
        const sync = () => pool.query('SELECT north_star_internal.staff_owner_seat_sync($1,$2)', [
            tenantId,
            environmentId,
        ]);
        // The colleague holds the published Admin role's own grants ("all"),
        // the widest role a company can hand out.
        const admin = (await pool.query(`SELECT grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key='admin'`, [tenantId, environmentId])).rows[0].grants;
        const colleagueRole = await holdOnly(colleague, 'staff-business:admin:test', admin);
        const seat = await holdOnly(owner, 'staff-owner', []);
        await sync();
        const target = {
            surfaceId: `${NS}surface.${f.local}_detail`,
            recordId: f.job.recordId,
            companyId: customer_link_fixture_js_1.company,
        };
        const outcome = (work) => work.then(() => 'done', (error) => String(error.code ?? error));
        const documents = f.app.runtime.documents;
        const list = (actor) => as(actor, (view) => documents.list(view, target));
        const template = (await pool.query(`SELECT revision->>'templateId' AS id
             FROM jsonb_array_elements(platform.document_app($1,$2)->'documentTemplateRevisions') revision
            WHERE revision->>'entityId'=$3`, [tenantId, environmentId, `${NS}entity.${f.local}`])).rows[0].id;
        const generate = (actor) => as(actor, (view) => documents.generate(view, target, template, (0, node_crypto_1.randomUUID)(), new AbortController().signal));
        // 1. The seated owner opens the record's documents, downloads one and
        // makes a new one.
        strict_1.default.equal(await outcome(list('manager')), 'done', 'the seated owner is refused documents');
        const [first] = await list('manager');
        let bytes = 0;
        await as('manager', (view) => documents.read(view, target, first.linkId, first.versionId, (_, body) => {
            bytes = body.length;
        }));
        strict_1.default.ok(bytes > 0, 'the owner downloaded nothing');
        const made = await generate('manager');
        strict_1.default.equal((await list('manager')).length, 2);
        // 2. The seated owner enrolls the customer and sends them the document.
        // Only the staff account and its session are fixtures.
        const session = (0, staff_protocol_js_1.secret)();
        await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Seated owner','Attended','active')`, [tenantId, environmentId, owner, (0, node_crypto_1.randomBytes)(32)]);
        await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,$4,'passkey','verified',now(),now(),now()+interval '1 hour',$5,now()+interval '5 minutes',$6)`, [
            tenantId,
            environmentId,
            owner,
            (0, node_crypto_1.randomUUID)(),
            (0, staff_protocol_js_1.digest)(session),
            (0, node_crypto_1.randomBytes)(32),
        ]);
        const send = (action, version) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
            const choice = {
                action,
                record: f.job.recordId,
                version,
                predecessor: null,
                company: customer_link_fixture_js_1.company,
                definition: f.link.definitionId,
            };
            const review = await f.identity.review(c, session, choice);
            return f.identity.confirm(c, session, choice, review.deadline, review.reviewed, review.requestId);
        });
        const enrollment = (await send('enroll-start', null)).contactEnrollment;
        strict_1.default.ok(enrollment, 'the owner cannot enroll a customer');
        const token = new URLSearchParams(new URL(enrollment).hash.slice(1)).get('enroll');
        const enrolled = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => c.query('SELECT platform.contact_complete_enrollment($1,$2,$3,$4,$5,$6,0,false) AS ok', [
            tenantId,
            environmentId,
            (0, staff_protocol_js_1.digest)(token),
            f.realm.generation,
            (0, node_crypto_1.randomUUID)(),
            (0, node_crypto_1.randomBytes)(32),
        ]));
        strict_1.default.equal(enrolled.rows[0].ok, true);
        strict_1.default.ok((await send('issue', made.versionId)).contactInvitation, 'the owner cannot send the document to the customer');
        // 3. Nobody else: the Admin colleague holds none of these rights and is
        // refused the same documents.
        strict_1.default.deepEqual((await held(colleagueRole)).filter(documentRight), [], 'a colleague with a role received a document permission');
        strict_1.default.notEqual(await outcome(list('buyer')), 'done');
        strict_1.default.notEqual(await outcome(generate('buyer')), 'done');
        const holders = await pool.query(`SELECT DISTINCT r.role_key FROM platform.current_policy_permission_grants g
           JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
          WHERE g.permission_id='northstar.documents:permission.void-signature' AND g.revoked_at IS NULL
            AND r.role_key NOT LIKE 'local-demo%'`);
        strict_1.default.deepEqual(holders.rows.map((row) => row.role_key), ['staff-owner']);
        // 4. Exactly the platform's own list. releasePolicyBindings names what
        // a release can be asked for; the seat holds the document part of it,
        // for active record types.
        const bytesOf = (await pool.query(`SELECT revision.desired_state AS state
             FROM platform.active_release_pointers p
             JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
             JOIN platform.app_package_revisions revision
               ON (revision.tenant_id,revision.revision_id)=(r.tenant_id,r.app_package_revision_id)
            WHERE (p.tenant_id,p.environment_id)=($1,$2)`, [tenantId, environmentId])).rows[0].state;
        const definition = JSON.parse(bytesOf.toString('utf8'));
        const inactive = new Set(definition.entities
            .filter((entity) => entity.lifecycle !== 'active')
            .map((entity) => entity.entityId));
        const bound = sorted((0, serving_gateways_js_1.releasePolicyBindings)(bytesOf, true)
            .map(({ permissionId, resourceId }) => [
            permissionId,
            resourceId,
        ])
            .filter(documentRight)
            .filter(([, resource]) => !inactive.has(resource)));
        const seated = (await held(seat)).filter(documentRight);
        // 5. A field no link prints stays undisclosed.
        const printed = [
            ...new Set([
                COMPANY_NAME,
                ...definition.customerLinks.flatMap((link) => link.purpose.disclosedFieldIds ?? []),
            ]),
        ];
        strict_1.default.ok(printed.includes(f.statusField));
        strict_1.default.ok(printed.length < definition.fields.length);
        strict_1.default.deepEqual(seated.filter(disclosure).map(([, field]) => field), [...printed].sort(), 'a field no link prints was disclosed');
        strict_1.default.deepEqual(seated, bound, 'the seat differs from the bindings');
        // 6. The same function on neighbouring designs: without a customer link
        // there is nobody to invite and nothing to disclose; a retired record
        // type takes no files.
        const rights = async (design) => (await pool.query('SELECT north_star_internal.staff_owner_document_grants($1::jsonb) AS grants', [JSON.stringify(design)])).rows[0].grants;
        const attachments = [
            'download',
            'upload',
            'view',
            'void-signature',
        ].map((action) => [
            `northstar.documents:permission.${action}`,
            ATTACHMENTS,
        ]);
        const [kept, retired] = definition.entities;
        strict_1.default.deepEqual(sorted(await rights({
            entities: [kept, { ...retired, lifecycle: 'retired' }],
        })), sorted([
            ...attachments,
            [
                kept.entityId.replace(':entity.', ':permission.document_attach_'),
                kept.entityId,
            ],
        ]), 'a design without a customer link, with one retired record type');
        strict_1.default.ok(seated.some(([, resource]) => resource === LINKS));
        // 7. Add-only: a right taken from the seat stays taken when the next
        // design is verified, and that design's new record type is followed.
        await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE (tenant_id,environment_id,role_id)=($1,$2,$3)
            AND permission_id='northstar.documents:permission.void-signature'`, [tenantId, environmentId, seat]);
        await f.live({
            kind: 'addRecordType',
            label: 'Later Card',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        });
        const later = await held(seat);
        strict_1.default.ok(later.some(([permission]) => permission === `${NS}permission.document_attach_custom_later_card`), 'the seat did not follow the newly verified design');
        strict_1.default.ok(!later.some(([permission]) => permission.endsWith('.void-signature')), 'a revoked right came back');
        strict_1.default.deepEqual((await held(colleagueRole)).filter(documentRight), []);
    });
});
