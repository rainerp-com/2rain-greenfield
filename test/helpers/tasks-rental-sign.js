"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openPapers = openPapers;
/**
 * TASKS-RENTAL: the paper of a hire and its customer on their own screen. The
 * steps are the ones the staff and contact services run. The passkey, the
 * virus scanner and who a sign-in belongs to are the test's own, as in
 * `customer-link-fixture.ts`; what the customer types is that fixture's name.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const contact_identity_js_1 = require("../../apps/api/src/contact-identity.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const tasks_rental_design_js_1 = require("./tasks-rental-design.js");
const tasks_rental_world_js_1 = require("./tasks-rental-world.js");
const signed_record_js_1 = require("./signed-record.js");
const N = 'northstar.app:';
const NORA = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The same company served by an application that can make papers. */
async function openPapers(w) {
    const { pool } = w;
    const { host, port, database, user } = pool.options;
    const url = (role) => `postgresql://${role}@${String(host)}:${String(port)}/${String(database)}`;
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const { rows } = await pool.query('SELECT slug FROM platform.tenants WHERE id=$1', [w.app.runtime.identity.tenantId]);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: url(String(user)),
        tenantSlug: rows[0].slug,
        port: 0,
        documentDemoScanner: true,
    });
    const { tenantId, environmentId } = w.app.runtime.identity;
    const principalId = await (0, tasks_rental_world_js_1.principalOf)(w.app.runtime, 'manager');
    const staff = {
        tenantId,
        environmentId,
        rpId: 'staff.test',
        identityOrigin: 'https://login.staff.test',
        erpOrigin: 'https://erp.business.test',
    };
    const realm = {
        tenantId,
        environmentId,
        origin: 'https://contact.customer.test',
        rpId: 'customer.test',
        generation: (0, node_crypto_1.randomUUID)(),
    };
    const identityPool = new pg_1.default.Pool({
        connectionString: url('north_star_identity'),
    });
    const reader = new pg_1.default.Pool({ connectionString: url('north_star_contact') });
    const identity = new contact_identity_js_1.ContactIdentity(identityPool, staff, realm, new contact_identity_js_1.ContactInvitations((0, node_crypto_1.generateKeyPairSync)('ed25519').privateKey));
    const patches = w.authored();
    const contract = patches.customerLinks.find((one) => JSON.stringify(one).includes(`${tasks_rental_design_js_1.HIRE}_`));
    const definition = String(contract.definitionId);
    const purpose = contract.purpose;
    const { templateId } = purpose;
    await pool.query('INSERT INTO platform.contact_realms VALUES($1,$2,$3,$4,$5)', [tenantId, environmentId, realm.origin, realm.rpId, realm.generation]);
    const staffSession = (0, staff_protocol_js_1.secret)();
    await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Nora Vale','Attended','active') ON CONFLICT DO NOTHING`, [tenantId, environmentId, principalId, (0, node_crypto_1.randomBytes)(32)]);
    await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,$4,'passkey','verified',now(),now(),now()+interval '1 hour',$5,now()+interval '5 minutes',$6)`, [
        tenantId,
        environmentId,
        principalId,
        (0, node_crypto_1.randomUUID)(),
        (0, staff_protocol_js_1.digest)(staffSession),
        (0, node_crypto_1.randomBytes)(32),
    ]);
    // An installer gives the owner these rights beside a link (DOC-GRANTS-1).
    for (const [permission, resource] of [
        ...['view', 'download', 'upload'].map((name) => [
            `northstar.documents:permission.${name}`,
            'northstar.documents:resource.attachments',
        ]),
        [`${N}permission.document_attach_${tasks_rental_design_js_1.HIRE}`, `${N}entity.${tasks_rental_design_js_1.HIRE}`],
        ...['issue', 'enroll'].map((name) => [
            `northstar.contacts:permission.${name}`,
            'northstar.contacts:resource.links',
        ]),
        ...purpose.disclosedFieldIds.map((id) => [
            id.replace(':field.', ':permission.customer_disclose_'),
            id,
        ]),
    ])
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, principalId, permission, resource]);
    const enroll = async (record) => {
        const choice = {
            action: 'enroll-start',
            record,
            version: null,
            predecessor: null,
            company: agent_world_js_1.COMPANY,
            definition,
        };
        const { contactEnrollment } = await (0, staff_identity_js_1.scoped)(identityPool, staff, async (c) => {
            const review = await identity.review(c, staffSession, choice);
            return identity.confirm(c, staffSession, choice, review.deadline, review.reviewed, review.requestId);
        });
        strict_1.default.ok(contactEnrollment, 'the customer was not enrolled');
        const token = new URLSearchParams(new URL(contactEnrollment).hash.slice(1)).get('enroll');
        const done = await (0, staff_identity_js_1.scoped)(identityPool, staff, (c) => c.query('SELECT platform.contact_complete_enrollment($1,$2,$3,$4,$5,$6,0,false) AS ok', [
            tenantId,
            environmentId,
            (0, staff_protocol_js_1.digest)(token),
            realm.generation,
            (0, node_crypto_1.randomUUID)(),
            (0, node_crypto_1.randomBytes)(32),
        ]));
        strict_1.default.equal(done.rows[0]?.ok, true);
    };
    const account = async (contactId) => (await pool.query('SELECT account_id FROM platform.contact_accounts WHERE company_id=$1 AND contact_id=$2', [agent_world_js_1.COMPANY, contactId])).rows[0].account_id;
    const grants = new Map();
    const redeem = async (invite, subject) => {
        const handle = (0, staff_protocol_js_1.secret)();
        const g = invite.claims;
        const { rows: done } = await (0, staff_identity_js_1.scoped)(identityPool, staff, async (c) => {
            const { rows: [begun], } = await c.query(`INSERT INTO platform.contact_ceremonies(tenant_id,environment_id,browser_digest,challenge,grant_id,restore_generation,issued_at,expires_at,consumed_at)
         SELECT $1,$2,$3,$4,$5,$6,n,n+interval '5 minutes',n FROM platform.staff_observed_time() n RETURNING authentication_id AS id`, [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)((0, staff_protocol_js_1.secret)()),
                (0, staff_protocol_js_1.secret)(),
                g.grant,
                realm.generation,
            ]);
            return c.query('SELECT platform.contact_redeem($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10),$11,$12) AS ok', [
                tenantId,
                environmentId,
                agent_world_js_1.COMPANY,
                subject,
                g.grant,
                realm.generation,
                g.issuer,
                g.aud,
                g.kid,
                g.exp,
                (0, staff_protocol_js_1.digest)(handle),
                begun.id,
            ]);
        });
        if (!done[0]?.ok)
            return null;
        grants.set(handle, g.grant);
        return handle;
    };
    const signer = (contact) => (0, signed_record_js_1.signerOf)({
        staff,
        staffSession,
        realm,
        identity,
        identityPool,
        reader,
        morgan: contact,
        account,
        redeem,
        read: (handle) => reader.query('SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)', [
            tenantId,
            environmentId,
            (0, staff_protocol_js_1.digest)(handle),
            realm.generation,
            grants.get(handle),
        ]),
    });
    /** The contract of a hire as a PDF, or why it is not made. */
    const print = async (record, who = NORA) => app.runtime.entry.run(who, (view) => app.runtime.documents.generate(view, {
        surfaceId: `${N}surface.${tasks_rental_design_js_1.HIRE}_detail`,
        recordId: record,
        companyId: agent_world_js_1.COMPANY,
    }, templateId, (0, node_crypto_1.randomUUID)(), new AbortController().signal));
    /** Printed, sent, read and signed by the customer. */
    const signed = async (record, customer, first = true) => {
        if (first)
            await enroll(record);
        const { versionId } = await print(record);
        const { request, sign } = signer(customer);
        return sign(await request(definition, record, versionId));
    };
    /** Whether Theo, with the role of the desk, can make that paper. */
    const deskPrints = (record) => print(record, {
        headers: { cookie: 'northstar-demo-actor=buyer' },
    }).then(() => 'made', (error) => `${String(error.code)} ${error.message}`);
    return {
        app,
        signed,
        deskPrints,
        async close() {
            await Promise.all([identityPool.end(), reader.end()]);
            await app.close();
        },
    };
}
