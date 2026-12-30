"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-5 (estimate 1027 s)
/**
 * SIGN-SLOT-CUSTOMIZE slice S2 on PostgreSQL (design note sections 4.3, 4.4, 6
 * and 8; migration 0138). The stored consent floor is read from the session's
 * tenant only and only by the Customize login; the server proposes the stored
 * maximum + 1; Request signature names a stored consent collision (C12),
 * refuses a retired slot in SQL, and after a consent change a new request
 * carries the new consent; record lines and the publish warning count only
 * live, open invitations, read from columns, never under the issuer's
 * authority. test/evidence/SIGN-SLOT-CUSTOMIZE-S2.expected-red.json names the
 * controls.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const contact_identity_js_1 = require("../../apps/api/src/contact-identity.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const signature_receipt_js_1 = require("../../packages/postgres-provider/src/signature-receipt.js");
const id = (suffix) => 'northstar.app:' + suffix;
const b64u = (b) => b.toString('base64url');
const local = 'custom_hire_docket';
const entity = id('entity.' + local);
const relation = id('relation.' + local + '_guarantor');
const fieldId = id('field.' + local + '_guarantor_signature');
const consentId = id('consent.' + local + '_guarantor_signature');
const templateId = id('template.' + local + '_sheet');
const revisionId = id('revision.' + local + '_sheet_1');
const title = 'Hire docket consent';
const words = (n) => `By typing my name and pressing Sign I agree to the attached hire docket (wording ${String(n)}).`;
const consentOf = (revision, text, locale = 'en-CA') => ({
    consentId,
    revision,
    locale,
    title,
    text,
});
const amend = (fromRevision, revision) => ({
    kind: 'amendSignatureConsent',
    schemaVersion: 'northstar.signature-consent-amend/v1',
    fieldId,
    fromRevision,
    revision,
    locale: 'en-CA',
    title,
    text: words(revision),
});
const consentDigest = (c) => (0, node_crypto_1.createHash)('sha256').update((0, canonicalize_js_1.canonicalize)(c), 'utf8').digest('hex');
(0, node_test_1.default)('SIGN-SLOT-CUSTOMIZE-S2: stored consent revisions, named refusals and live invitations', { timeout: 1_500_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('sign-slot-floor', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        const runtimeUrl = f.databaseUrl.replace(/^postgresql:\/\/[^@]+@/u, 'postgresql://north_star_runtime@');
        const runtime = new pg_1.default.Pool({ connectionString: runtimeUrl, max: 2 });
        try {
            // One record type with a guarantor, its sheet and a signature slot.
            await f.live({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Hire docket',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text', required: true }],
                    },
                    {
                        kind: 'addLink',
                        entity,
                        target: id('entity.party'),
                        label: 'Guarantor',
                        recipientScope: 'tenantShared',
                        required: false,
                    },
                    {
                        kind: 'addDocumentTemplateRevision',
                        schemaVersion: 'northstar.document-template-revision/v1',
                        templateId,
                        revisionId,
                        previousRevisionId: null,
                        entityId: entity,
                        label: 'Hire docket',
                        documentKind: 'workOrder',
                        headerQueryId: id('query.' + local + '_get'),
                        identityFieldId: id('field.' + local + '_name'),
                        currencyFieldId: null,
                        format: {
                            locale: 'en-CA',
                            timeZone: 'America/Edmonton',
                            currency: 'CAD',
                            dateStyle: 'medium',
                            numberGrouping: true,
                            pageSize: 'LETTER',
                        },
                        layout: [
                            { kind: 'heading', text: 'Hire docket' },
                            {
                                kind: 'field',
                                label: 'Docket',
                                fieldId: id('field.' + local + '_name'),
                            },
                        ],
                        pageNumbers: true,
                    },
                    {
                        kind: 'addDocumentField',
                        schemaVersion: 'northstar.document-field/v1',
                        type: 'signature',
                        entityId: entity,
                        fieldId,
                        label: 'Guarantor signature',
                        source: { kind: 'template', templateId },
                        consent: consentOf(1, words(1)),
                        order: 'sequential',
                        signers: [
                            {
                                position: 1,
                                roleId: id('signer.' + local + '_guarantor'),
                                label: 'Guarantor',
                                party: { kind: 'contact', relationId: relation },
                                capacityLabel: 'Authorized representative',
                            },
                        ],
                        completion: { kind: 'none' },
                    },
                ],
            });
            const signLink = (0, customer_link_js_1.draftCustomerLink)((await f.customize.service.targets()).customerLinkTargets ?? [], {
                kind: 'declareCustomerLink',
                revisionId,
                label: 'Send for signature',
                contactRelationId: relation,
                maximumLifetimeHours: 2,
                signatureFieldId: fieldId,
            });
            strict_1.default.equal(signLink.purpose.kind, 'sign');
            await f.live(signLink);
            let unrelated = 0;
            const publishUnrelated = () => f.live({
                kind: 'addField',
                entity,
                field: { label: 'Note ' + String(++unrelated), type: 'text' },
            });
            // Grants. The viewer holds every permission the issuer holds except
            // void, through a role of its own, so a line it reads under the
            // issuer's authority would show Void.
            const grant = (permission, resource) => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
            SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
            const nameField = id('field.' + local + '_name');
            await grant(nameField.replace(':field.', ':permission.customer_disclose_'), nameField);
            const attachments = 'northstar.documents:resource.attachments';
            for (const p of ['view', 'download', 'void-signature'])
                await grant('northstar.documents:permission.' + p, attachments);
            const viewer = (0, node_crypto_1.randomUUID)(), viewerRole = (0, node_crypto_1.randomUUID)();
            await f.pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'test.signature-viewer')`, [tenantId, environmentId, viewerRole]);
            // TRAIN-8: the viewer's role copies the issuer's grants; it is
            // re-copied before the authority subtest, because since RB-3a a
            // published field's report permission is granted at activation to
            // the roles that read its list (the issuer's), not to this test role.
            const copyIssuerGrants = () => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          SELECT DISTINCT ON (g.permission_id) g.tenant_id,g.environment_id,$4,g.permission_id,g.resource_id
          FROM platform.current_policy_memberships m JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
            AND g.permission_id<>'northstar.documents:permission.void-signature'
            AND g.role_id<>$4
          ORDER BY g.permission_id,g.resource_id
          ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, viewerRole]);
            await copyIssuerGrants();
            await f.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
          VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`, [tenantId, environmentId, viewer, viewerRole]);
            const docket = async (name) => (await f.world.create(local, { name }, { guarantor: f.morgan }))
                .recordId;
            const publish = async (record) => (await f.publish(record, local, templateId)).versionId;
            // The runtime login as Customize and the Record page use it.
            const asRuntime = async (principal, run) => {
                const c = await runtime.connect();
                try {
                    await c.query('BEGIN');
                    if (principal)
                        await c.query(`SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, principal]);
                    return await run(c);
                }
                finally {
                    await c.query('ROLLBACK');
                    c.release();
                }
            };
            const floor = (consent, principal) => asRuntime(principal, async (c) => (await c.query('SELECT platform.consent_revision_floor($1) AS floor', [consent])).rows[0].floor);
            const waiting = () => asRuntime(f.principalId, async (c) => (await c.query('SELECT platform.live_sign_invitation_count() AS count')).rows[0].count);
            const lines = (record, principal) => asRuntime(principal, async (c) => (await c.query('SELECT * FROM platform.signature_record_lines($1,$2,$3)', [customer_link_fixture_js_1.company, entity, record])).rows);
            const store = (tenant, environment, c) => f.pool.query(`INSERT INTO platform.consent_text_revisions VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now())`, [
                tenant,
                environment,
                consentDigest(c),
                c.consentId,
                c.revision,
                c.locale,
                c.title,
                c.text,
                Buffer.from((0, canonicalize_js_1.canonicalize)(c), 'utf8'),
            ]);
            // Request signature on the identity connection, as the staff
            // passkey confirmation runs it (contract-signatures.test.ts).
            const staffDigest = (0, staff_protocol_js_1.digest)(f.staffSession);
            const requestTerms = (c, record, version, requestId) => c
                .query('SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms', [
                tenantId,
                environmentId,
                staffDigest,
                customer_link_fixture_js_1.company,
                signLink.definitionId,
                record,
                version,
                'request-signature',
                null,
                f.realm.generation,
                requestId,
                null,
            ])
                .then((r) => r.rows[0].terms);
            const termsFor = (record, version) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => requestTerms(c, record, version, (0, node_crypto_1.randomUUID)()));
            const request = async (record, version) => {
                const claims = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                    const requestId = (0, node_crypto_1.randomUUID)();
                    const terms = await requestTerms(c, record, version, requestId);
                    strict_1.default.ok(terms && !('refusal' in terms), JSON.stringify(terms));
                    const now = (await c.query('SELECT floor(extract(epoch FROM platform.staff_observed_time()))::double precision AS now')).rows[0].now;
                    return (await c.query('SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,to_timestamp($8),$9) AS result', [
                        tenantId,
                        environmentId,
                        staffDigest,
                        JSON.stringify(terms),
                        Buffer.from((0, canonicalize_js_1.canonicalize)(terms.consent)),
                        null,
                        f.identity.invitations.keyId,
                        now + 3600,
                        requestId,
                    ])).rows[0].result;
                });
                strict_1.default.ok(claims, 'staff requested a signature');
                const handle = await f.redeem({ url: '', claims }, await f.account(f.morgan));
                strict_1.default.ok(handle, 'the named contact redeems a sign invitation');
                return { handle, grant: claims.grant };
            };
            const scope = (i) => [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)(i.handle),
                f.realm.generation,
                i.grant,
            ];
            const context = async (i) => (await f.reader.query('SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context', scope(i))).rows[0].context;
            const typed = 'Morgan Ellison';
            const signNow = async (i) => {
                await f.read(i.handle);
                const ctx = await context(i);
                strict_1.default.ok(ctx, 'the sign page opens');
                const intent = (0, signature_receipt_js_1.intentText)({
                    grantId: i.grant,
                    obligationId: String(ctx.obligationId),
                    pointerRevision: Number(ctx.pointerRevision),
                    position: Number(ctx.position),
                    versionId: String(ctx.versionId),
                    pdfSha256: String(ctx.pdfSha256),
                    consentDigest: String(ctx.consentDigest),
                    outcome: 'sign',
                    captureDigest: (0, signature_receipt_js_1.sha256Hex)(Buffer.from(typed, 'utf8')),
                    nonce: b64u((0, node_crypto_1.randomBytes)(32)),
                });
                const challenge = (await f.reader.query('SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS challenge', [...scope(i), 'sign', typed, Buffer.from(intent, 'utf8')])).rows[0].challenge;
                strict_1.default.ok(challenge, 'a challenge opens after reading');
                const auth = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                    const browser = (0, staff_protocol_js_1.digest)((0, node_crypto_1.randomBytes)(16).toString('hex'));
                    const begun = (await c.query('SELECT * FROM platform.contact_sign_ceremony_begin($1,$2,$3,$4,$5)', [
                        tenantId,
                        environmentId,
                        (0, staff_protocol_js_1.digest)(i.handle),
                        browser,
                        challenge,
                    ])).rows[0];
                    await c.query('SELECT * FROM platform.contact_sign_ceremony_answer($1,$2,$3,$4,$5,$6,$7)', [
                        tenantId,
                        environmentId,
                        begun.authentication_id,
                        browser,
                        (0, node_crypto_1.randomBytes)(37),
                        Buffer.from(JSON.stringify({
                            type: 'webauthn.get',
                            challenge: b64u(challenge),
                            origin: f.realm.origin,
                        })),
                        (0, node_crypto_1.randomBytes)(64),
                    ]);
                    await c.query('SELECT platform.contact_ceremony_verified($1,$2,$3,1) AS ok', [tenantId, environmentId, begun.authentication_id]);
                    return begun.authentication_id;
                });
                const draft = (await f.reader.query('SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS draft', [...scope(i), challenge, auth, typed])).rows[0].draft;
                strict_1.default.ok(draft, 'the receipt draft is available');
                const at = (await f.reader.query('SELECT platform.signature_proposed_time() AS at')).rows[0].at;
                const receipt = Buffer.from((0, canonicalize_js_1.canonicalize)({
                    ...draft,
                    receiptId: (0, node_crypto_1.randomUUID)(),
                    occurredAt: at,
                }), 'utf8');
                const rows = (await f.reader.query('SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...scope(i), (0, node_crypto_1.randomUUID)(), challenge, receipt, auth])).rows;
                strict_1.default.equal(rows.length, 1, 'the signature was stored');
                return JSON.parse(receipt.toString('utf8'));
            };
            // The API's review and confirm, as the staff confirmation page runs them.
            const choice = (record, version) => ({
                action: 'request-signature',
                company: customer_link_fixture_js_1.company,
                definition: signLink.definitionId,
                record,
                version,
                predecessor: null,
            });
            const review = (record, version) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.review(c, f.staffSession, choice(record, version)));
            const confirm = (record, version, reviewed) => {
                const consent = reviewed.terms.consent;
                return (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.confirm(c, f.staffSession, choice(record, version), reviewed.deadline, reviewed.reviewed, reviewed.requestId, { consentId: consent.consentId, revision: consent.revision }));
            };
            const refusedWith = async (run, sentence, harm) => strict_1.default.rejects(run, (error) => {
                strict_1.default.ok(error instanceof contact_identity_js_1.ContactRequestRefused, `${harm}: ${String(error)}`);
                strict_1.default.equal(error.message, sentence, harm);
                return true;
            }, harm);
            const a = await docket('HD-1 scissor lift');
            const b = await docket('HD-2 boom lift');
            const signed = await docket('HD-3 telehandler');
            await t.test('sign-slot-floor-grant: only the Customize login may read consent revisions and the waiting count', async () => {
                const roles = (await f.pool.query(`SELECT rolname,
                  has_function_privilege(oid,'platform.consent_revision_floor(text)','EXECUTE') AS floor,
                  has_function_privilege(oid,'platform.live_sign_invitation_count()','EXECUTE') AS count
                FROM pg_roles WHERE rolname LIKE 'north_star%' AND NOT rolsuper ORDER BY rolname`)).rows;
                strict_1.default.ok(roles.some((r) => r.rolname === 'north_star_contact'));
                for (const r of roles) {
                    const allowed = r.rolname === 'north_star_runtime';
                    strict_1.default.equal(r.floor, allowed, r.rolname === 'north_star_contact'
                        ? 'the contact login may read consent revisions'
                        : `${r.rolname} may read consent revisions: ${String(r.floor)}`);
                    strict_1.default.equal(r.count, allowed, `${r.rolname} may read the waiting count: ${String(r.count)}`);
                }
            });
            await t.test("sign-slot-floor-tenant: the floor reads the session's tenant only and is NULL without one", async () => {
                const other = (0, node_crypto_1.randomUUID)(), otherEnvironment = (0, node_crypto_1.randomUUID)();
                await f.pool.query("INSERT INTO platform.tenants(id,slug) VALUES($1,'sign-slot-floor-other')", [other]);
                await f.pool.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'production')", [other, otherEnvironment]);
                const foreign = id('consent.custom_foreign_probe');
                for (const revision of [1, 7])
                    await store(other, otherEnvironment, {
                        ...consentOf(revision, words(revision)),
                        consentId: foreign,
                    });
                strict_1.default.equal(await floor(foreign, f.principalId), 0, "the floor read another tenant's consent");
                strict_1.default.equal(await floor(consentId, null), null, 'a session without an identity read a floor of 0');
            });
            await t.test('sign-slot-floor: the server proposes the stored maximum + 1 after a re-baseline', async () => {
                // A re-baseline kept rows for revisions 1-4 of a consent whose
                // package revision is 1 again.
                const probe = id('consent.custom_rebaseline_probe');
                for (const revision of [1, 2, 3, 4])
                    await store(tenantId, environmentId, {
                        ...consentOf(revision, words(revision)),
                        consentId: probe,
                    });
                try {
                    strict_1.default.equal(await floor(probe, f.principalId), 4);
                    strict_1.default.deepEqual(await f.customize.service.nextConsentRevision(probe, 1), { next: 5, steps: [5] }, 'the form proposed a stored revision');
                    strict_1.default.deepEqual(await f.customize.service.nextConsentRevision(consentId, 1), { next: 2, steps: [2] });
                }
                finally {
                    // The same consent with revision 2 stored in another locale (a
                    // revert after a failed activation, then a re-amend): 3 (K6).
                    // Stored whatever the assertions above say: sign-slot-c12
                    // depends on it.
                    await store(tenantId, environmentId, consentOf(2, words(2) + ' Earlier.', 'en-US'));
                }
                strict_1.default.deepEqual(await f.customize.service.nextConsentRevision(consentId, 1), { next: 3, steps: [3] }, 'the form proposed a stored revision');
            });
            await t.test('sign-slot-floor-form: the New signature slot form drafts the stored maximum + 1 (S3)', async () => {
                // A re-baseline kept revisions 1-4 of the consent a new "Owner
                // signature" slot on this record type would mint.
                const owner = id('consent.custom_' + local + '_owner_signature');
                for (const revision of [1, 2, 3, 4])
                    await store(tenantId, environmentId, {
                        ...consentOf(revision, words(revision)),
                        consentId: owner,
                    });
                const drafted = await f.customize.service.draftSignatureSlot({
                    kind: 'addSignatureSlot',
                    entityId: entity,
                    label: 'Owner signature',
                    consentText: words(9),
                });
                strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
                const diff = drafted.renderedDiff;
                strict_1.default.match(diff, /revision 5\b/u, 'the form proposed a stored revision');
                strict_1.default.match(diff, /Adds the signature slot “Owner signature”/u);
            });
            await t.test('sign-slot-retired-no-link: SQL refuses a request on a retired slot whatever the release says', async () => {
                // S3 fix round 1 (S2 review B4): a slot the compiler retired, read
                // by the real platform.signature_slot. Only the sign link is
                // redirected to it, a release the compiler refuses (C9).
                const witness = id('field.' + local + '_witness_signature');
                await f.live({
                    kind: 'addDocumentField',
                    schemaVersion: 'northstar.document-field/v1',
                    type: 'signature',
                    entityId: entity,
                    fieldId: witness,
                    label: 'Witness signature',
                    source: { kind: 'template', templateId },
                    consent: {
                        ...consentOf(1, words(1)),
                        consentId: id('consent.' + local + '_witness_signature'),
                    },
                    order: 'sequential',
                    signers: [
                        {
                            position: 1,
                            roleId: id('signer.' + local + '_witness'),
                            label: 'Witness',
                            party: { kind: 'contact', relationId: relation },
                            capacityLabel: 'Witness',
                        },
                    ],
                    completion: { kind: 'none' },
                });
                await f.live({
                    kind: 'retireSignatureSlot',
                    schemaVersion: 'northstar.signature-slot-retire/v1',
                    fieldId: witness,
                });
                const version = await publish(a);
                strict_1.default.ok(await termsFor(a, version), 'an active slot takes a request');
                const released = (await f.pool.query(`SELECT platform.signature_slot(platform.document_app($1,$2,p.release_id),$3) AS slot
                FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`, [tenantId, environmentId, witness])).rows[0]?.slot;
                strict_1.default.equal(released?.lifecycle, 'retired', 'the released slot does not carry its retirement where the SQL fence reads it');
                strict_1.default.match(signLink.definitionId, /^[a-z0-9_.:]+$/u);
                strict_1.default.match(witness, /^[a-z0-9_.:]+$/u);
                await f.pool.query(`
              ALTER FUNCTION platform.document_app(uuid,uuid,uuid) RENAME TO document_app_as_released;
              CREATE FUNCTION platform.document_app(t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb
              LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $fn$
                SELECT CASE WHEN jsonb_typeof(x.app->'customerLinks')='array' THEN jsonb_set(x.app,'{customerLinks}',
                  (SELECT jsonb_agg(CASE WHEN l->>'definitionId'='${signLink.definitionId}'
                    THEN jsonb_set(l,'{purpose,fieldId}',to_jsonb('${witness}'::text)) ELSE l END)
                  FROM jsonb_array_elements(x.app->'customerLinks') l)) ELSE x.app END
                FROM (SELECT platform.document_app_as_released(t,e,release_key) AS app) x
              $fn$`);
                try {
                    strict_1.default.equal(await termsFor(a, version), null, 'a request was possible on a retired signature slot');
                }
                finally {
                    await f.pool.query(`
                DROP FUNCTION platform.document_app(uuid,uuid,uuid);
                ALTER FUNCTION platform.document_app_as_released(uuid,uuid,uuid) RENAME TO document_app`);
                }
            });
            await t.test('sign-slot-c12: a stored consent collision in another locale is named at Request signature', async () => {
                // Revision 2 was stored earlier in en-US with other words
                // (sign-slot-floor stored it).
                // A hand-written amend ignores the server's proposal (3) and
                // publishes 2.
                await f.live(amend(1, 2));
                const version = await publish(a);
                try {
                    strict_1.default.deepEqual(await termsFor(a, version), { refusal: 'consent-revision-taken', revision: 2, title }, 'a stored consent collision was not named');
                    await refusedWith(() => review(a, version), `Consent revision 2 of “${title}” was stored earlier with different words, so no signature can be requested under it; in Customize, use Change consent wording to save it as a new revision.`, 'the API did not name the stored consent collision (C12)');
                }
                finally {
                    await f.live(amend(2, 3));
                }
                strict_1.default.ok((await termsFor(a, version)) !== null);
            });
            await t.test('sign-slot-confirm-sentence: a consent change is C13, any other change C13g', async () => {
                let version = await publish(a);
                let reviewed = await review(a, version);
                await publishUnrelated();
                await refusedWith(() => confirm(a, version, reviewed), 'Something on this request changed while this page was open; open Request signature again.', 'a changed release read as a changed consent (C13g)');
                version = await publish(a);
                reviewed = await review(a, version);
                await f.live(amend(3, 4));
                await refusedWith(() => confirm(a, version, reviewed), 'The consent changed while this page was open; open Request signature again.', 'a changed consent read as the generic refusal (C13)');
            });
            await t.test('sign-slot-rerequest-new-consent: after a consent change the old link ends and a new request carries the new consent', async () => {
                const first = await request(a, await publish(a));
                let [line] = await lines(a, f.principalId);
                strict_1.default.equal(line?.consent_revision, 4);
                strict_1.default.equal(line?.invitation_live, true, 'a live request read as ended');
                await f.live(amend(4, 5));
                strict_1.default.equal(await context(first), null, 'the link issued under consent revision 4 still opens');
                [line] = await lines(a, f.principalId);
                strict_1.default.equal(line?.status, 'open');
                strict_1.default.equal(line?.invitation_live, false, 'an invitation ended by the consent change read as live');
                const again = await request(a, await publish(a));
                const now = consentDigest(consentOf(5, words(5)));
                [line] = await lines(a, f.principalId);
                strict_1.default.equal(line?.consent_digest, now, 'a new request carried the old consent digest');
                strict_1.default.equal(line?.consent_revision, 5);
                const receipt = await signNow(again);
                strict_1.default.equal(receipt.consent.revision, 5);
                strict_1.default.equal(receipt.consent.sha256, now);
            });
            await t.test('sign-slot-wrong-signer: after the record names another contact the old signer is refused and the line reads ended', async () => {
                // S3 fix round 1 (S2 review B3): the one dead case columns miss.
                const d = await docket('HD-4 forklift');
                const invite = await request(d, await publish(d));
                let [line] = await lines(d, f.principalId);
                strict_1.default.equal(line?.invitation_live, true, 'a live request read as ended');
                const storage = (await f.pool.query('SELECT platform.document_storage($1,$2) AS storage', [
                    tenantId,
                    environmentId,
                ])).rows[0].storage;
                const e = storage.entities.find((v) => v.entityId === entity);
                const r = storage.relations.find((v) => v.relationId === relation);
                const physical = (name) => {
                    strict_1.default.match(name, /^[a-z][a-z0-9_]+$/u);
                    return '"' + name + '"';
                };
                await f.pool.query(`UPDATE north_star_module.${physical(e.physicalTableName)} SET ${physical(r.relationColumn.physicalName)}=$1
              WHERE tenant_id=$2 AND environment_id=$3 AND record_id=$4 AND ${physical(e.legalEntity.column)}=$5`, [f.taylor, tenantId, environmentId, d, customer_link_fixture_js_1.company]);
                [line] = await lines(d, f.principalId);
                strict_1.default.equal(line?.status, 'open');
                strict_1.default.equal(line?.invitation_live, false, 'an invitation to a replaced contact read as live');
                strict_1.default.equal(await context(invite), null, 'the replaced contact could still open the sign page');
            });
            await t.test('sign-slot-count-open: the publish warning counts open invitations only', async () => {
                // A publish ends every live invitation; then HD-3 is signed (its
                // grant stays live for the receipt page) and b waits.
                await publishUnrelated();
                strict_1.default.equal(await waiting(), 0, 'an ended invitation was counted');
                await signNow(await request(signed, await publish(signed)));
                await request(b, await publish(b));
                strict_1.default.equal(await waiting(), 1, 'a signed invitation was counted as waiting');
            });
            await t.test("sign-slot-issuer-authority: a record line is read under the viewer's authority", async () => {
                // S3 fix round 1 (S2 review B2): the viewer holds every
                // permission the issuer holds except void, as the grant claims.
                await copyIssuerGrants();
                const held = async (principal) => (await f.pool.query(`SELECT coalesce(array_agg(DISTINCT g.permission_id ORDER BY g.permission_id),'{}') AS permissions
                  FROM platform.current_policy_memberships m JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
                  WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [tenantId, environmentId, principal])).rows[0].permissions;
                const issuerHolds = await held(f.principalId);
                strict_1.default.ok(issuerHolds.includes('northstar.documents:permission.void-signature'));
                strict_1.default.deepEqual(await held(viewer), issuerHolds.filter((p) => p !== 'northstar.documents:permission.void-signature'), 'the viewer does not hold every issuer permission except void');
                const [asViewer] = await lines(b, viewer);
                strict_1.default.ok(asViewer, 'the viewer sees the line');
                strict_1.default.equal(asViewer.invitation_live, true);
                strict_1.default.equal(asViewer.can_download, true, 'the viewer was refused a permission it holds');
                strict_1.default.equal(asViewer.can_void, false, "a record line was read under the issuer's authority");
                const [asIssuer] = await lines(b, f.principalId);
                strict_1.default.equal(asIssuer?.can_void, true);
                await publishUnrelated();
                strict_1.default.equal(await waiting(), 0, 'an ended invitation was counted');
                const [ended] = await lines(b, viewer);
                strict_1.default.equal(ended?.status, 'open');
                strict_1.default.equal(ended?.invitation_live, false, 'an invitation ended by a publish read as live');
            });
        }
        finally {
            await runtime.end();
        }
    }, undefined, undefined, false, 
    // S3 fix round 1: the witness slot's add and retire are two more
    // releases; 1024 MB filled at the last subtest on CI (sqlstate 53100).
    { dataSizeMegabytes: 2048 });
});
