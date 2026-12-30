"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-113 (estimate 528 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const receipt_sealer_js_1 = require("../../apps/api/src/receipt-sealer.js");
const signature_receipt_js_1 = require("../../packages/postgres-provider/src/signature-receipt.js");
const stored_zip_js_1 = require("../../packages/postgres-provider/src/stored-zip.js");
// X14 slice 4a-1. Every record type, template, signature slot and sign link
// below is authored through Customize; no code names a business.
const id = (suffix) => 'northstar.app:' + suffix;
const b64u = (b) => b.toString('base64url');
(0, node_test_1.default)('a named contact signs the exact issued version', { timeout: 1700000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('contract-sign', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        // Rental and repair: an agreement with priced lines in its own currency.
        const local = 'custom_rental_agreement', entity = id('entity.' + local), lines = local + '_lines';
        // Handyman: a change order signed by the homeowner.
        const orderLocal = 'custom_change_order', order = id('entity.' + orderLocal);
        await f.live({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Rental Agreement',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        { label: 'Currency', type: 'currency', required: true },
                    ],
                },
                {
                    kind: 'addLineTable',
                    entity,
                    label: 'Lines',
                    fields: [
                        { label: 'Description', type: 'text', required: true },
                        {
                            label: 'Rate',
                            type: 'money',
                            currency: { kind: 'stored', fieldLabel: 'Currency' },
                            required: true,
                        },
                    ],
                },
                {
                    kind: 'addLink',
                    entity,
                    target: id('entity.party'),
                    label: 'Customer',
                    recipientScope: 'tenantShared',
                    required: false,
                },
                {
                    kind: 'addRecordType',
                    label: 'Change Order',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: order,
                    target: id('entity.party'),
                    label: 'Homeowner',
                    recipientScope: 'tenantShared',
                    required: false,
                },
            ],
        });
        const format = {
            locale: 'en-CA',
            timeZone: 'America/Edmonton',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        };
        const field = (name) => id('field.' + local + '_' + name);
        const lineField = (name) => id('field.' + lines + '_' + name);
        const agreementSheet = {
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: id('template.custom_rental_agreement_sheet'),
            revisionId: id('revision.custom_rental_agreement_sheet_1'),
            previousRevisionId: null,
            entityId: entity,
            label: 'Rental agreement',
            documentKind: 'quote',
            headerQueryId: id('query.' + local + '_get'),
            identityFieldId: field('name'),
            currencyFieldId: field('currency'),
            format,
            layout: [
                { kind: 'heading', text: 'Rental agreement' },
                { kind: 'field', label: 'Agreement', fieldId: field('name') },
                {
                    kind: 'table',
                    label: 'Equipment',
                    queryId: id('query.' + lines + '_list'),
                    parentRelationId: id('relation.' + lines + '_parent'),
                    currencyFieldId: null,
                    columns: [
                        { fieldId: lineField('description'), label: 'Description' },
                        { fieldId: lineField('rate'), label: 'Rate' },
                    ],
                },
            ],
            pageNumbers: true,
        };
        const orderSheet = {
            ...agreementSheet,
            templateId: id('template.custom_change_order_sheet'),
            revisionId: id('revision.custom_change_order_sheet_1'),
            entityId: order,
            label: 'Change order',
            documentKind: 'workOrder',
            headerQueryId: id('query.' + orderLocal + '_get'),
            identityFieldId: id('field.' + orderLocal + '_name'),
            currencyFieldId: null,
            layout: [
                { kind: 'heading', text: 'Change order' },
                {
                    kind: 'field',
                    label: 'Change',
                    fieldId: id('field.' + orderLocal + '_name'),
                },
            ],
        };
        const consent = {
            consentId: id('consent.rental_agreement'),
            revision: 2,
            locale: 'en-CA',
            title: 'Rental agreement consent',
            text: 'By typing my name and pressing Sign I agree to the attached agreement for the listed equipment and rates.',
        };
        const slotField = id('field.' + local + '_customer_signature');
        const orderSlotField = id('field.' + orderLocal + '_homeowner_signature');
        const slot = (entityId, fieldId, templateId, relationId, c, label) => ({
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'signature',
            entityId,
            fieldId,
            label,
            source: { kind: 'template', templateId },
            consent: c,
            order: 'sequential',
            signers: [
                {
                    position: 1,
                    roleId: id('signer.customer'),
                    label: 'Customer',
                    party: { kind: 'contact', relationId },
                    capacityLabel: 'Authorized representative',
                },
            ],
            completion: { kind: 'none' },
        });
        await f.live({
            kind: 'changeSet',
            patches: [
                agreementSheet,
                orderSheet,
                slot(entity, slotField, agreementSheet.templateId, id('relation.' + local + '_customer'), consent, 'Customer signature'),
                slot(order, orderSlotField, orderSheet.templateId, id('relation.' + orderLocal + '_homeowner'), {
                    ...consent,
                    consentId: id('consent.change_order'),
                    revision: 1,
                    title: 'Change order consent',
                    text: 'By typing my name and pressing Sign I approve this change to the work and its price.',
                }, 'Homeowner signature'),
            ],
        });
        const targets = (await f.customize.service.targets()).customerLinkTargets ?? [];
        const signLink = (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: agreementSheet.revisionId,
            label: 'Sign rental agreement',
            contactRelationId: id('relation.' + local + '_customer'),
            maximumLifetimeHours: 2,
            signatureFieldId: slotField,
        });
        const orderLink = (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: orderSheet.revisionId,
            label: 'Sign change order',
            contactRelationId: id('relation.' + orderLocal + '_homeowner'),
            maximumLifetimeHours: 2,
            signatureFieldId: orderSlotField,
        });
        strict_1.default.equal(signLink.purpose.kind, 'sign');
        await f.live({ kind: 'changeSet', patches: [signLink, orderLink] });
        const grant = (permission, resource) => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const disclose = (f_) => f_.replace(':field.', ':permission.customer_disclose_');
        for (const disclosed of [
            field('name'),
            field('currency'),
            lineField('description'),
            lineField('rate'),
            id('field.' + orderLocal + '_name'),
        ])
            await grant(disclose(disclosed), disclosed);
        const attachments = 'northstar.documents:resource.attachments';
        for (const p of ['view', 'download', 'void-signature'])
            await grant('northstar.documents:permission.' + p, attachments);
        const physical = async (entityId) => (await f.pool.query(`SELECT ent->>'physicalTableName' AS tab, ent #>> '{optimisticRevision,column}' AS rev
            FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
            WHERE ent->>'entityId'=$3`, [tenantId, environmentId, entityId])).rows[0];
        const lineTable = await physical(id('entity.' + lines));
        const revisionOf = async (record, table) => Number((await f.pool.query(`SELECT "${table.rev}"::text AS rev FROM north_star_module."${table.tab}" WHERE record_id=$1`, [record])).rows[0].rev);
        const agreement = async (name, rate = '480') => {
            const record = await f.world.create(local, { name, currency: 'CAD' }, { customer: f.morgan });
            const line = await f.world.create(lines, { line_number: '1', description: 'Scissor lift', rate }, { parent: record.recordId });
            return { record: record.recordId, line: line.recordId };
        };
        const publish = async (record, type = local, templateId = agreementSheet.templateId) => (await f.publish(record, type, templateId)).versionId;
        const editRate = async (line, rate) => f.world.invoke(lines + '_update', {
            recordId: line,
            expectedRevision: await revisionOf(line, lineTable),
            patch: { [lineField('rate')]: rate },
        });
        const staffDigest = (0, staff_protocol_js_1.digest)(f.staffSession);
        // Request signature: the staff terms and commit on the identity
        // connection, as the staff passkey confirmation runs them.
        const requestTerms = (c, record, version, requestId, definition = signLink.definitionId) => c
            .query('SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms', [
            tenantId,
            environmentId,
            staffDigest,
            customer_link_fixture_js_1.company,
            definition,
            record,
            version,
            'request-signature',
            null,
            f.realm.generation,
            requestId,
            null,
        ])
            .then((r) => r.rows[0].terms);
        const request = async (record, version, definition = signLink.definitionId) => {
            const claims = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                const requestId = (0, node_crypto_1.randomUUID)();
                const terms = await requestTerms(c, record, version, requestId, definition);
                if (!terms)
                    return null;
                const now = (await c.query('SELECT floor(extract(epoch FROM platform.staff_observed_time()))::double precision AS now')).rows[0].now;
                const result = await c.query('SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,to_timestamp($8),$9) AS result', [
                    tenantId,
                    environmentId,
                    staffDigest,
                    JSON.stringify(terms),
                    Buffer.from((0, canonicalize_js_1.canonicalize)(terms.consent)),
                    null,
                    f.identity.invitations.keyId,
                    now + 3600,
                    requestId,
                ]);
                return result.rows[0].result;
            });
            if (!claims)
                return null;
            const handle = await f.redeem({ url: '', claims }, await f.account(f.morgan));
            strict_1.default.ok(handle, 'the named contact redeems a sign invitation');
            return { handle, grant: claims.grant, record, version };
        };
        const requested = async (record, version, definition) => {
            const i = await request(record, version, definition);
            strict_1.default.ok(i, 'staff requested a signature');
            return i;
        };
        const scope = (i) => [
            tenantId,
            environmentId,
            (0, staff_protocol_js_1.digest)(i.handle),
            f.realm.generation,
            i.grant,
        ];
        const context = async (i) => (await f.reader.query('SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context', scope(i))).rows[0].context;
        const name = 'Morgan Ellison';
        const open = async (i, typed = name) => {
            const ctx = await context(i);
            if (!ctx)
                return null;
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
            return (await f.reader.query('SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS challenge', [...scope(i), 'sign', typed, Buffer.from(intent, 'utf8')])).rows[0].challenge;
        };
        // The database suite supplies the verifier's result: verified only
        // when `verify` (the identity service calls it after
        // verifyAuthenticationResponse succeeds).
        const ceremony = async (i, challenge, verify = true) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
            const browser = (0, staff_protocol_js_1.digest)((0, node_crypto_1.randomBytes)(16).toString('hex'));
            const begun = (await c.query('SELECT * FROM platform.contact_sign_ceremony_begin($1,$2,$3,$4,$5)', [tenantId, environmentId, (0, staff_protocol_js_1.digest)(i.handle), browser, challenge])).rows[0];
            strict_1.default.ok(begun, 'a sign ceremony begins for an open challenge');
            const answered = await c.query('SELECT * FROM platform.contact_sign_ceremony_answer($1,$2,$3,$4,$5,$6,$7)', [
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
            strict_1.default.equal(answered.rowCount, 1);
            if (verify)
                strict_1.default.equal((await c.query('SELECT platform.contact_ceremony_verified($1,$2,$3,1) AS ok', [tenantId, environmentId, begun.authentication_id])).rows[0].ok, true);
            return begun.authentication_id;
        });
        const proposedTime = async () => (await f.reader.query('SELECT platform.signature_proposed_time() AS at')).rows[0].at;
        const receiptFor = async (i, challenge, auth, typed = name, occurredAt) => {
            const draft = (await f.reader.query('SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS draft', [...scope(i), challenge, auth, typed])).rows[0].draft;
            strict_1.default.ok(draft, 'the receipt draft is available');
            return Buffer.from((0, canonicalize_js_1.canonicalize)({
                ...draft,
                receiptId: (0, node_crypto_1.randomUUID)(),
                occurredAt: occurredAt ?? (await proposedTime()),
            }), 'utf8');
        };
        const commit = async (i, challenge, auth, receipt, key = (0, node_crypto_1.randomUUID)()) => (await f.reader.query('SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...scope(i), key, challenge, receipt, auth])).rows;
        const signNow = async (i) => {
            await f.read(i.handle);
            const challenge = await open(i);
            strict_1.default.ok(challenge, 'a challenge opens after reading');
            const auth = await ceremony(i, challenge);
            return commit(i, challenge, auth, await receiptFor(i, challenge, auth));
        };
        const signatures = async (record) => (await f.pool.query("SELECT count(*)::int AS n FROM platform.signature_outcomes x JOIN platform.signature_obligations o USING(obligation_id) WHERE o.record_id=$1 AND x.kind='signed'", [record])).rows[0].n;
        const obligation = async (record) => (await f.pool.query('SELECT * FROM platform.signature_obligations WHERE record_id=$1', [record])).rows[0];
        await t.test('a named contact signs and the receipt binds the exact version', async () => {
            const a = await agreement('RA-1042 replacement lift');
            const v3 = await publish(a.record);
            const i = await requested(a.record, v3);
            const rows = await signNow(i);
            strict_1.default.equal(rows.length, 1, 'the signature was stored');
            const stored = (await f.pool.query('SELECT * FROM platform.signature_outcomes WHERE outcome_id=$1', [rows[0].outcome])).rows[0];
            const receipt = JSON.parse(stored.receipt.toString('utf8'));
            strict_1.default.equal((0, canonicalize_js_1.canonicalize)(receipt), stored.receipt.toString('utf8'));
            strict_1.default.equal((0, signature_receipt_js_1.sha256Hex)(stored.receipt), stored.receipt_sha256);
            strict_1.default.equal(receipt.document.versionId, v3);
            strict_1.default.equal(receipt.document.sha256, stored.digest);
            strict_1.default.equal(receipt.capture.value, name);
            strict_1.default.equal(receipt.slot.label, 'Customer signature');
            strict_1.default.equal(receipt.consent.revision, 2);
            // The challenge recomputes from the retained intent.
            const challenge = JSON.parse(stored.client_data_json.toString('utf8'))
                .challenge;
            strict_1.default.equal(challenge, b64u(Buffer.from((0, signature_receipt_js_1.sha256Hex)(Buffer.concat([
                Buffer.from('northstar.sign-intent/v1\n'),
                stored.intent,
            ])), 'hex')));
            strict_1.default.equal((await obligation(a.record)).status, 'complete');
            const trust = await f.pool.query('SELECT 1 FROM platform.trust_business_change_documents WHERE invocation_id=$1 AND record_id=$2', [stored.invocation_id, a.record]);
            strict_1.default.equal(trust.rowCount, 1, 'one trust receipt names the record');
            // A signed grant stays live: context still reads, open refuses.
            strict_1.default.equal((await context(i))?.status, 'complete');
            strict_1.default.equal(await open(i), null, 'a complete obligation opens nothing');
            // An exact retry returns the stored receipt; double sign is refused.
            strict_1.default.equal(await signatures(a.record), 1);
        });
        await t.test('a double sign stores one outcome and an exact retry returns it', async () => {
            const a = await agreement('Two tabs');
            const i = await requested(a.record, await publish(a.record));
            await f.read(i.handle);
            const first = (await open(i)), second = (await open(i));
            const authA = await ceremony(i, first), authB = await ceremony(i, second);
            const key = (0, node_crypto_1.randomUUID)();
            const receiptA = await receiptFor(i, first, authA);
            const receiptB = await receiptFor(i, second, authB);
            const [x, y] = await Promise.all([
                commit(i, first, authA, receiptA, key),
                commit(i, second, authB, receiptB),
            ]);
            strict_1.default.equal(x.length + y.length, 1, 'exactly one signature');
            strict_1.default.equal(await signatures(a.record), 1);
            if (x.length) {
                const retry = await commit(i, first, authA, receiptA, key);
                strict_1.default.equal(retry[0]?.outcome, x[0].outcome);
            }
        });
        await t.test('R2 a same-bytes re-request kills the earlier challenge', async () => {
            const a = await agreement('Same bytes');
            const v = await publish(a.record);
            const i = await requested(a.record, v);
            await f.read(i.handle);
            const challenge = (await open(i));
            const auth = await ceremony(i, challenge);
            // The pointer moves to n+1 over the same version and digest.
            const before = await obligation(a.record);
            await requested(a.record, v);
            const after = await obligation(a.record);
            strict_1.default.equal(after.digest, before.digest);
            strict_1.default.equal(Number(after.pointer_revision), Number(before.pointer_revision) + 1);
            // Receipt bytes carry the obligation's current pointer, version and digest.
            const receipt = Buffer.from((0, canonicalize_js_1.canonicalize)({
                ...(await draftDirect(challenge, auth, i)),
                occurredAt: await proposedTime(),
            }));
            strict_1.default.deepEqual(await commit(i, challenge, auth, receipt), [], 'an earlier pointer signed');
            strict_1.default.equal(await signatures(a.record), 0);
        });
        // A draft built as the superuser from the obligation's current values,
        // for cases where the contact's grant is no longer current.
        // The writer computes captions under the issuer's authority (as
        // contact_recipient installs it), so the draft does the same.
        async function draftDirect(challenge, auth, i) {
            const c = await f.pool.connect();
            try {
                await c.query('BEGIN');
                await c.query(`SELECT set_config('north_star.tenant_id',g.tenant_id::text,true),
              set_config('north_star.environment_id',g.environment_id::text,true),
              set_config('north_star.principal_id',g.issuer_id::text,true)
            FROM platform.contact_grants g WHERE g.grant_id=$1`, [i.grant]);
                return (await c.query(`SELECT platform.signature_sign_body(g,o,ch,cer,$3,NULL,$4::uuid) AS body
              FROM platform.contact_grants g JOIN platform.signature_obligations o ON o.obligation_id=g.obligation_id,
                platform.signature_challenges ch, platform.contact_ceremonies cer
              WHERE g.grant_id=$1 AND ch.challenge_digest=$2 AND cer.authentication_id=$5`, [i.grant, challenge, name, (0, node_crypto_1.randomUUID)(), auth])).rows[0].body;
            }
            finally {
                await c.query('ROLLBACK');
                c.release();
            }
        }
        await t.test('R3 a challenge for v3 cannot sign a repointed v4', async () => {
            const a = await agreement('Repointed');
            const v3 = await publish(a.record);
            const i = await requested(a.record, v3);
            await f.read(i.handle);
            const challenge = (await open(i));
            const auth = await ceremony(i, challenge);
            const v4 = await publish(a.record);
            const v4digest = (await f.pool.query('SELECT digest FROM platform.document_versions WHERE version_id=$1', [v4])).rows[0].digest;
            // Fixture: repoint without a pointer bump (no writer does this).
            await f.pool.query('UPDATE platform.signature_obligations SET version_id=$2,digest=$3 WHERE record_id=$1', [a.record, v4, v4digest]);
            const receipt = await receiptFor(i, challenge, auth);
            strict_1.default.equal(JSON.parse(receipt.toString())
                .document.sha256, v4digest);
            strict_1.default.deepEqual(await commit(i, challenge, auth, receipt), [], 'a repointed digest signed');
            strict_1.default.equal(await signatures(a.record), 0);
        });
        await t.test('R4 a second signed outcome at one position is refused', async () => {
            const a = await agreement('Backstop');
            const i = await requested(a.record, await publish(a.record));
            const [signed] = await signNow(i);
            strict_1.default.ok(signed);
            // As the table owner, bypassing the writer and every trigger: only
            // the partial unique index stands.
            const c = await f.pool.connect();
            try {
                await c.query('BEGIN');
                await c.query("SET LOCAL session_replication_role='replica'");
                await strict_1.default.rejects(c.query(`INSERT INTO platform.signature_outcomes(tenant_id,environment_id,company_id,outcome_id,obligation_id,pointer_revision,position,kind,
                signer_account_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,
                capture,capture_digest,authentication_id,intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,
                served_at,disclose_event_id,grant_id,request_key,request_digest,release_id,fence,occurred_at,receipt,receipt_sha256,event_id,invocation_id)
              SELECT tenant_id,environment_id,company_id,gen_random_uuid(),obligation_id,pointer_revision,position,kind,
                signer_account_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,
                capture,capture_digest,gen_random_uuid(),intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,
                served_at,disclose_event_id,grant_id,gen_random_uuid(),request_digest,release_id,fence,occurred_at,receipt,receipt_sha256,gen_random_uuid(),gen_random_uuid()
              FROM platform.signature_outcomes WHERE outcome_id=$1`, [signed.outcome]), /signature_one_outcome/u, 'a second outcome was stored');
            }
            finally {
                await c.query('ROLLBACK');
                c.release();
            }
            strict_1.default.equal(await signatures(a.record), 1);
        });
        await t.test('R5 an unverified assertion signs nothing', async () => {
            const a = await agreement('Bad assertion');
            const i = await requested(a.record, await publish(a.record));
            await f.read(i.handle);
            const challenge = (await open(i));
            // The reply carries the right challenge; verification failed, so
            // verified_at stays null while answered_at is set and recent.
            const auth = await ceremony(i, challenge, false);
            const receipt = await receiptFor(i, challenge, auth);
            strict_1.default.deepEqual(await commit(i, challenge, auth, receipt), [], 'an unverified ceremony signed');
            strict_1.default.equal(await signatures(a.record), 0);
        });
        await t.test('R6 an edited rate after v3 refuses the v3 signature', async () => {
            const a = await agreement('Rate change');
            const i = await requested(a.record, await publish(a.record));
            await f.read(i.handle);
            const challenge = (await open(i));
            const auth = await ceremony(i, challenge);
            const receipt = await receiptFor(i, challenge, auth);
            strict_1.default.equal((await editRate(a.line, '540')).outcome, 'succeeded');
            strict_1.default.deepEqual(await commit(i, challenge, auth, receipt), [], 'a stale version signed');
            strict_1.default.equal(await signatures(a.record), 0);
        });
        await t.test('R13 a withdrawn disclosure yields zero bytes on a sign link', async () => {
            const a = await agreement('Withdrawn field');
            const i = await requested(a.record, await publish(a.record));
            const withdrawn = await f.pool.query('DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) RETURNING *', [tenantId, environmentId, disclose(lineField('rate'))]);
            strict_1.default.ok(withdrawn.rowCount);
            try {
                const read = await f.read(i.handle);
                strict_1.default.equal(read.rows.length, 0, 'a withdrawn field was disclosed');
            }
            finally {
                await grant(disclose(lineField('rate')), lineField('rate'));
            }
        });
        await t.test('R14 no challenge without a disclosure in this session', async () => {
            const a = await agreement('Unread');
            const i = await requested(a.record, await publish(a.record));
            strict_1.default.equal(await open(i), null, 'a challenge opened unread');
        });
        await t.test('the time on a receipt is bounded by the ceremony and the database clock', async () => {
            const a = await agreement('Clock bounds');
            const i = await requested(a.record, await publish(a.record));
            await f.read(i.handle);
            const challenge = (await open(i));
            const auth = await ceremony(i, challenge);
            const early = await receiptFor(i, challenge, auth, name, '2020-01-01T00:00:00.000000Z');
            strict_1.default.deepEqual(await commit(i, challenge, auth, early), []);
            const late = await receiptFor(i, challenge, auth, name, '2999-01-01T00:00:00.000000Z');
            strict_1.default.deepEqual(await commit(i, challenge, auth, late), []);
            const ok = await receiptFor(i, challenge, auth);
            strict_1.default.equal((await commit(i, challenge, auth, ok)).length, 1);
        });
        await t.test('a ceremony for another grant, another credential or a consumed prompt cannot sign', async () => {
            const a = await agreement('Foreign ceremony');
            const b = await agreement('Second agreement');
            const i = await requested(a.record, await publish(a.record));
            const j = await requested(b.record, await publish(b.record));
            await f.read(i.handle);
            await f.read(j.handle);
            const ci = (await open(i)), cj = (await open(j));
            const authJ = await ceremony(j, cj);
            // j's verified ceremony over j's challenge cannot complete i.
            strict_1.default.deepEqual(await commit(i, ci, authJ, await receiptFor(j, cj, authJ)), []);
            // A ceremony consumed by a newer prompt from the same browser is unusable.
            const authI = await ceremony(i, ci);
            await f.pool.query('UPDATE platform.contact_ceremonies SET consumed_at=now() WHERE authentication_id=$1', [authI]);
            strict_1.default.deepEqual(await commit(i, ci, authI, await receiptFor(i, ci, authI)), []);
            strict_1.default.equal(await signatures(a.record), 0);
        });
        await t.test('sign versus re-request: point first kills the old grant; sign first refuses the point', async () => {
            const a = await agreement('Point first');
            const v = await publish(a.record);
            const i = await requested(a.record, v);
            await f.read(i.handle);
            const challenge = (await open(i));
            const auth = await ceremony(i, challenge);
            const receipt = await receiptFor(i, challenge, auth);
            await requested(a.record, v);
            strict_1.default.deepEqual(await commit(i, challenge, auth, receipt), []);
            strict_1.default.equal(await signatures(a.record), 0);
            const b = await agreement('Sign first');
            const vb = await publish(b.record);
            const k = await requested(b.record, vb);
            strict_1.default.equal((await signNow(k)).length, 1);
            strict_1.default.equal(await request(b.record, vb), null, 'a complete obligation needs a void first');
        });
        await t.test('sign versus a line edit: the edit waits on the header and the slot reads changed since', async () => {
            const a = await agreement('Line race');
            const i = await requested(a.record, await publish(a.record));
            await f.read(i.handle);
            const challenge = (await open(i));
            const auth = await ceremony(i, challenge);
            const receipt = await receiptFor(i, challenge, auth);
            const signer = new pg_1.default.Client({
                connectionString: f.databaseUrl.replace(/\/\/[^@]+@/u, '//north_star_contact@'),
            });
            await signer.connect();
            try {
                await signer.query('BEGIN');
                const signed = await signer.query('SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...scope(i), (0, node_crypto_1.randomUUID)(), challenge, receipt, auth]);
                strict_1.default.equal(signed.rowCount, 1);
                const edit = editRate(a.line, '540');
                await new Promise((resolve) => setTimeout(resolve, 300));
                await signer.query('COMMIT');
                strict_1.default.equal((await edit).outcome, 'succeeded');
            }
            finally {
                await signer.end();
            }
            strict_1.default.equal(await signatures(a.record), 1);
            const changed = (await f.pool.query(`SELECT NOT platform.document_generated_allowed(v.generated_source,v.release_id,$2,$3,$1,true) AS changed
            FROM platform.signature_obligations o JOIN platform.document_versions v USING(version_id) WHERE o.record_id=$1`, [a.record, customer_link_fixture_js_1.company, entity])).rows[0].changed;
            strict_1.default.equal(changed, true, 'the record changed since the signature');
        });
        await t.test('a replacement invitation keeps the pointer and is refused once signed', async () => {
            const a = await agreement('Reissue');
            const i = await requested(a.record, await publish(a.record));
            strict_1.default.equal((await signNow(i)).length, 1);
            await strict_1.default.rejects(f
                .staffAction('reissue', a.record, i.version, i.grant)
                .catch((e) => {
                throw e;
            }));
        });
        // Replace invitation on the sign link, as the staff page reviews it.
        const reissueTerms = (record, version, prior) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => c
            .query('SELECT platform.contact_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS terms', [
            tenantId,
            environmentId,
            staffDigest,
            customer_link_fixture_js_1.company,
            signLink.definitionId,
            record,
            version,
            'reissue',
            prior,
            f.realm.generation,
            (0, node_crypto_1.randomUUID)(),
        ])
            .then((r) => r.rows[0].terms));
        await t.test("D4 a replacement sign invitation keeps the obligation's version", async () => {
            const a = await agreement('Reissue version');
            const v1 = await publish(a.record);
            const i = await requested(a.record, v1);
            const v2 = await publish(a.record);
            strict_1.default.ok(await reissueTerms(a.record, v1, i.grant), 'the same version can replace the invitation');
            strict_1.default.equal(await reissueTerms(a.record, v2, i.grant), null, 'a replacement swapped in another version');
        });
        const sealerPool = new pg_1.default.Pool({
            connectionString: f.databaseUrl.replace(/\/\/[^@]+@/u, '//north_star_receipt_signer@'),
            max: 2,
        });
        const sealerDir = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'receipt-sealer-'));
        const alarms = [];
        const sealer = {
            db: (0, receipt_sealer_js_1.pgSealerDb)(sealerPool),
            dir: sealerDir,
            operator: 'operator',
            alarm: (a) => alarms.push(a),
        };
        try {
            const root = await (0, receipt_sealer_js_1.initRoot)(sealer);
            // The office Record's Signatures section (staff runtime gateway).
            const documents = f.app.runtime.documents;
            const target = (recordId) => ({
                surfaceId: id('surface.' + local + '_detail'),
                recordId,
                companyId: customer_link_fixture_js_1.company,
            });
            const office = (record) => f.app.runtime.entry.run({}, (v) => documents.signatures(v, target(record), [root]));
            const officeBundle = (record, outcome) => f.app.runtime.entry.run({}, (v) => documents.signatureBundle(v, target(record), outcome, [root]));
            await t.test('a sealed signature reads signed on the Record and downloads a receipt that verifies', async () => {
                const a = await agreement('Office agreement');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                const before = (await office(a.record)).lines[0].outcomes[0];
                strict_1.default.equal(before.seal, 'pending');
                strict_1.default.equal(before.canDownload, false);
                await (0, receipt_sealer_js_1.start)(sealer, { once: true });
                const read = await office(a.record);
                strict_1.default.deepEqual(read.roots, [root]);
                const line = read.lines[0];
                strict_1.default.equal(line.label, 'Customer signature');
                strict_1.default.equal(line.fieldId, slotField);
                const outcome = line.outcomes[0];
                strict_1.default.equal(outcome.outcomeId, signed.outcome);
                strict_1.default.equal(outcome.seal, 'sealed');
                strict_1.default.equal(outcome.canDownload, true);
                strict_1.default.equal(line.canVoid, true);
                const files = (0, stored_zip_js_1.readReceiptBundle)((await officeBundle(a.record, signed.outcome)).bytes);
                strict_1.default.equal(files.seals.length, 1);
                strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)(files, { rootKids: [root] }).text, 'valid — revocation not checked (no current key set supplied)');
            });
            await t.test('ROLE-CHOICES-1 a signed paper and its signer are shown only to who may read all it was made from', async () => {
                const a = await agreement('Signed with its rates');
                const unsigned = await agreement('Not signed yet');
                const paper = await publish(unsigned.record);
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                await (0, receipt_sealer_js_1.start)(sealer, { once: true });
                const headers = { cookie: 'northstar-demo-actor=manager' };
                const them = await f.app.runtime.entry.run({ headers }, (v) => Promise.resolve(v.principalId));
                // One role in this company: the record, its files, not its lines.
                const read = (type) => [id(`permission.${type}_read`), id(`entity.${type}`)];
                const pairs = [
                    [
                        'northstar.runtime:permission.semantic-query-boundary',
                        'northstar.runtime:gateway.semantic-query',
                    ],
                    [
                        'northstar.runtime:permission.legal-entity-read-scope',
                        'northstar.runtime:scope.legal-entity',
                    ],
                    read(local),
                    ...['view', 'download'].map((what) => [
                        `northstar.documents:permission.${what}`,
                        'northstar.documents:resource.attachments',
                    ]),
                ];
                const role = (0, node_crypto_1.randomUUID)();
                await f.pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenantId, environmentId, them]);
                await f.pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [tenantId, environmentId, role, 'opens-files']);
                const give = (permission, resource) => f.pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)', [tenantId, environmentId, role, permission, resource]);
                for (const [permission, resource] of pairs)
                    await give(permission, resource);
                await f.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [tenantId, environmentId, them, role, customer_link_fixture_js_1.company]);
                const theirs = () => f.app.runtime.entry.run({ headers }, (v) => documents.signatures(v, target(a.record), [root]));
                const bundle = () => f.app.runtime.entry.run({ headers }, (v) => documents.signatureBundle(v, target(a.record), signed.outcome, [root]));
                // They do read the record and its files.
                strict_1.default.deepEqual(await f.app.runtime.entry.run({ headers }, (v) => documents.list(v, target(a.record))), [], 'the paper stands among the files');
                strict_1.default.deepEqual((await theirs()).lines, [], 'the signer of a paper is shown to who may not read it');
                await strict_1.default.rejects(bundle(), { status: 404 });
                // Its lines too, but not the name of the company, which no role of
                // one company reads yet: still neither.
                await give(...read(lines));
                strict_1.default.deepEqual((await theirs()).lines, []);
                await strict_1.default.rejects(bundle(), { status: 404 });
                // ROLE-PDF-1: the tick for papers opens a paper nobody signed, and
                // neither a signed one, nor its bundle, nor its signer.
                await give('northstar.runtime:permission.semantic-operation-boundary', 'northstar.runtime:gateway.semantic-operation');
                await give(id(`permission.document_paper_${local}`), id(`entity.${local}`));
                const papers = (record) => f.app.runtime.entry.run({ headers }, (v) => documents.list(v, target(record)));
                strict_1.default.deepEqual((await papers(unsigned.record)).map((one) => one.versionId), [paper]);
                const named = await papers(a.record);
                const { rows: kept } = await f.pool.query('SELECT link_id AS link, version_id AS version FROM platform.document_versions WHERE record_id=$1', [a.record]);
                strict_1.default.equal(kept.length, 1);
                const opened = await f.app.runtime.entry
                    .run({ headers }, (v) => documents.read(v, target(a.record), kept[0].link, kept[0].version, () => undefined))
                    .then(() => 'opened', (error) => error.status);
                strict_1.default.deepEqual((await theirs()).lines, []);
                await strict_1.default.rejects(bundle(), { status: 404 });
                // The owner has both, also after the design of the lines changed.
                const stands = async () => {
                    const line = (await office(a.record)).lines[0];
                    strict_1.default.equal(line.outcomes[0].canDownload, true);
                    strict_1.default.ok((await officeBundle(a.record, signed.outcome)).bytes.length >
                        1000);
                };
                await stands();
                await f.live({
                    kind: 'addField',
                    entity: id('entity.' + lines),
                    field: { label: 'Serial', type: 'text', required: false },
                });
                await stands();
                // Said last: the change above gave everybody their rights again.
                strict_1.default.deepEqual(named, [], 'a signed paper is named by the tick');
                strict_1.default.equal(opened, 404, 'a signed paper is opened by the tick');
            });
            await t.test('R15 a junk seal reads cannot be verified and offers no download', async () => {
                const a = await agreement('Junk seal');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                const junk = (await f.pool.query(`INSERT INTO platform.signature_receipt_seals(tenant_id,environment_id,outcome_id,kid,sealed_at,signature)
                SELECT x.tenant_id,x.environment_id,x.outcome_id,k.kid,x.occurred_at+interval '1 second',$2
                  FROM platform.signature_outcomes x, platform.receipt_signing_keys k
                 WHERE x.outcome_id=$1 AND k.retired_at IS NULL AND k.revoked_at IS NULL
                RETURNING seal_id`, [signed.outcome, (0, node_crypto_1.randomBytes)(64)])).rows[0].seal_id;
                const outcome = (await office(a.record)).lines[0].outcomes[0];
                strict_1.default.equal(outcome.seal, 'unverifiable', 'a junk seal verified');
                strict_1.default.equal(outcome.canDownload, false);
                await strict_1.default.rejects(officeBundle(a.record, signed.outcome), {
                    status: 403,
                });
                const flagged = (await f.pool.query('SELECT flagged_at IS NOT NULL AS flagged FROM platform.signature_receipt_seals WHERE seal_id=$1', [junk])).rows[0].flagged;
                strict_1.default.equal(flagged, true, 'the junk seal was flagged');
            });
            await t.test('D3 a wrong root setting flags no good seal, and only the office can flag', async () => {
                const a = await agreement('Wrong root');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                await (0, receipt_sealer_js_1.start)(sealer, { once: true });
                const wrongRoot = (0, node_crypto_1.randomBytes)(32).toString('base64url');
                const read = await f.app.runtime.entry.run({}, (v) => documents.signatures(v, target(a.record), [wrongRoot]));
                strict_1.default.equal(read.lines[0].outcomes[0].seal, 'unverifiable', 'a seal read as verified under a wrong root');
                const flagged = (await f.pool.query('SELECT count(*)::int AS n FROM platform.signature_receipt_seals WHERE outcome_id=$1 AND flagged_at IS NOT NULL', [signed.outcome])).rows[0].n;
                strict_1.default.equal(flagged, 0, 'a good seal was flagged under a wrong root');
                strict_1.default.equal((await office(a.record)).lines[0].outcomes[0].seal, 'sealed');
                const contactMayFlag = (await f.pool.query("SELECT has_function_privilege('north_star_contact','platform.signature_seal_flag(uuid,uuid)','EXECUTE') AS may")).rows[0].may;
                strict_1.default.equal(contactMayFlag, false, 'the contact login may flag a seal');
            });
            const keyRows = async () => (await f.reader.query('SELECT platform.receipt_key_history() AS keys')).rows[0].keys;
            const bundleFor = async (i) => {
                const rows = (await f.reader.query('SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,true)', scope(i))).rows;
                const signed = rows.find((r) => r.kind === 'signed');
                return {
                    receipt: signed.receipt,
                    pdf: signed.document,
                    seals: signed.seals.map(({ kid, sealedAt, sig }) => ({
                        kid,
                        alg: 'Ed25519',
                        sealedAt,
                        sig,
                    })),
                    keys: await keyRows(),
                    rows,
                };
            };
            await t.test('the isolated sealer seals a receipt that verifies offline from the pinned root', async () => {
                const a = await agreement('Sealed agreement');
                const i = await requested(a.record, await publish(a.record));
                strict_1.default.equal((await signNow(i)).length, 1);
                await (0, receipt_sealer_js_1.start)(sealer, { once: true });
                const bundle = await bundleFor(i);
                strict_1.default.equal(bundle.seals.length, 1);
                strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)(bundle, { rootKids: [root] }).text, 'valid — revocation not checked (no current key set supplied)');
                const edited = Buffer.from(bundle.receipt
                    .toString()
                    .replace(/"occurredAt":"(\d{4})/u, (_, y) => `"occurredAt":"${String(Number(y) - 1)}`));
                strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, receipt: edited }, { rootKids: [root] }).ok, false);
                // Note 11a: a running sealer commits one more seal by the old key
                // after the rotation read its time; the old key's retirement is
                // still later than that seal.
                const late = await agreement('Late seal');
                const [lateSigned] = await signNow(await requested(late.record, await publish(late.record)));
                let lateSeal;
                const racing = {
                    ...sealer,
                    db: {
                        ...sealer.db,
                        keyRegister: async (r) => {
                            if (r.eventKind === 'rotate' && lateSeal === undefined) {
                                const w = (await sealerPool.query('SELECT * FROM platform.signature_seal_work(0)')).rows[0];
                                lateSeal = (await sealerPool.query('SELECT platform.signature_seal($1,$2,$3,$4,NULL) AS id', [
                                    lateSigned.outcome,
                                    w.active_kid,
                                    w.db_now,
                                    (0, node_crypto_1.randomBytes)(64),
                                ])).rows[0].id;
                            }
                            return sealer.db.keyRegister(r);
                        },
                    },
                };
                // After a rotation the original bundle still verifies.
                await (0, receipt_sealer_js_1.rotate)(racing);
                strict_1.default.ok(lateSeal);
                const retiredAfter = (await f.pool.query(`SELECT k.retired_at>s.sealed_at AS ok FROM platform.signature_receipt_seals s
                  JOIN platform.receipt_signing_keys k USING(kid) WHERE s.seal_id=$1`, [lateSeal])).rows[0].ok;
                strict_1.default.equal(retiredAfter, true, 'the old key retired before a seal it made');
                const later = await bundleFor(i);
                strict_1.default.equal((0, signature_receipt_js_1.verifyReceiptBundle)({ ...bundle, keys: later.keys }, { rootKids: [root] }).ok, true);
                strict_1.default.equal((0, signature_receipt_js_1.trustedKeys)(later.keys, [root]).keys.length, 2);
            });
            await t.test('R8 only the sealer login stores a seal', async () => {
                const a = await agreement('Seal grant');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                const active = (await sealerPool.query('SELECT * FROM platform.signature_seal_work(0)')).rows[0];
                for (const role of [
                    'north_star_contact',
                    'north_star_runtime',
                    'north_star_workflow_worker',
                ]) {
                    const client = new pg_1.default.Client({
                        connectionString: f.databaseUrl.replace(/\/\/[^@]+@/u, '//' + role + '@'),
                    });
                    await client.connect();
                    try {
                        const at = (await f.pool.query('SELECT platform.signature_proposed_time() AS at')).rows[0].at;
                        await client
                            .query('SELECT platform.signature_seal($1,$2,$3,$4,NULL)', [
                            signed.outcome,
                            active.active_kid,
                            at,
                            (0, node_crypto_1.randomBytes)(64),
                        ])
                            .catch(() => undefined);
                    }
                    finally {
                        await client.end();
                    }
                }
                const seals = await f.pool.query('SELECT 1 FROM platform.signature_receipt_seals WHERE outcome_id=$1', [signed.outcome]);
                strict_1.default.equal(seals.rowCount, 0, 'another login stored a seal');
            });
            await t.test('the sealer login can execute nothing but its five functions', async () => {
                const { rows } = await f.pool.query(`SELECT p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname IN ('platform','north_star_internal','north_star_module','public')
              AND has_function_privilege('north_star_receipt_signer',p.oid,'EXECUTE') ORDER BY 1`);
                const granted = rows
                    .map((r) => r.name)
                    .filter((n) => /seal|receipt_key/u.test(n));
                strict_1.default.deepEqual(granted, [
                    'receipt_key_register',
                    'receipt_key_retire',
                    'receipt_key_revoke',
                    'signature_seal',
                    'signature_seal_work',
                ]);
                const tables = await f.pool.query(`SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='platform' AND c.relkind='r'
              AND (has_table_privilege('north_star_receipt_signer',c.oid,'SELECT') OR has_table_privilege('north_star_receipt_signer',c.oid,'INSERT')
                OR has_table_privilege('north_star_receipt_signer',c.oid,'UPDATE'))`);
                strict_1.default.equal(tables.rowCount, 0);
            });
            await t.test('the seal writer refuses a time outside its bound and a retired key', async () => {
                const a = await agreement('Seal bounds');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                const work = (await sealerPool.query('SELECT * FROM platform.signature_seal_work(0)')).rows[0];
                await strict_1.default.rejects(sealerPool.query('SELECT platform.signature_seal($1,$2,$3,$4,NULL)', [
                    signed.outcome,
                    work.active_kid,
                    '2020-01-01T00:00:00.000000Z',
                    (0, node_crypto_1.randomBytes)(64),
                ]));
                await strict_1.default.rejects(sealerPool.query('SELECT platform.signature_seal($1,$2,$3,$4,NULL)', [signed.outcome, root, work.db_now, (0, node_crypto_1.randomBytes)(64)]), /not the active key/u);
                // A second successor of one kid is refused.
                await strict_1.default.rejects(f.pool.query("INSERT INTO platform.receipt_signing_keys(kid,alg,spki,activated_at,predecessor_kid,rotation_statement) SELECT encode(sha256('x'::bytea),'hex'),'Ed25519','x'::bytea,now(),$1,$2", [root, (0, node_crypto_1.randomBytes)(64)]));
                // Retirement and revocation are set once.
                await strict_1.default.rejects(sealerPool.query('SELECT platform.receipt_key_retire($1,$2,$3)', [
                    root,
                    work.db_now,
                    'operator',
                ]));
            });
            await t.test('note 11d the seal writer refuses when the database clock went backwards', async () => {
                const a = await agreement('Clock backwards');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                const work = (await sealerPool.query('SELECT * FROM platform.signature_seal_work(0)')).rows[0];
                // The staff clock's floor an hour ahead: staff_observed_time() is NULL.
                await f.pool.query("SELECT setval('north_star_internal.staff_clock_microseconds',(extract(epoch FROM clock_timestamp())*1000000)::bigint+3600000000)");
                try {
                    await strict_1.default.rejects(sealerPool.query('SELECT platform.signature_seal($1,$2,$3,$4,NULL)', [
                        signed.outcome,
                        work.active_kid,
                        work.db_now,
                        (0, node_crypto_1.randomBytes)(64),
                    ]), /refused/u, 'a seal was stored with no observed time');
                }
                finally {
                    await f.pool.query("SELECT setval('north_star_internal.staff_clock_microseconds',(extract(epoch FROM clock_timestamp())*1000000)::bigint)");
                }
            });
            await t.test('R9 a void keeps the original and adds a void receipt', async () => {
                const a = await agreement('Voided agreement');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                const voided = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                    const requestId = (0, node_crypto_1.randomUUID)();
                    const terms = (await c.query('SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms', [
                        tenantId,
                        environmentId,
                        staffDigest,
                        customer_link_fixture_js_1.company,
                        signLink.definitionId,
                        a.record,
                        null,
                        'void-signature',
                        signed.outcome,
                        f.realm.generation,
                        requestId,
                        'Customer asked to correct the rate',
                    ])).rows[0].terms;
                    strict_1.default.ok(terms, 'void terms');
                    const at = (await c.query('SELECT platform.signature_proposed_time() AS at')).rows[0].at;
                    const receipt = Buffer.from((0, canonicalize_js_1.canonicalize)({
                        ...terms.receipt,
                        receiptId: (0, node_crypto_1.randomUUID)(),
                        occurredAt: at,
                    }));
                    return (await c.query('SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result', [
                        tenantId,
                        environmentId,
                        staffDigest,
                        JSON.stringify(terms),
                        null,
                        receipt,
                        null,
                        null,
                        requestId,
                    ])).rows[0].result;
                });
                strict_1.default.equal(voided?.voided, true);
                const rows = (await f.reader.query('SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,false)', scope(i))).rows;
                strict_1.default.equal(rows.length, 2, 'the void outcome is missing');
                const original = rows.find((r) => r.kind === 'signed');
                const voidReceipt = JSON.parse(rows.find((r) => r.kind === 'voided').receipt.toString());
                strict_1.default.equal(voidReceipt.voids.receiptSha256, original.receipt_sha256);
                strict_1.default.equal((await obligation(a.record)).status, 'voided');
                // Note 10c: the office bundle of the voided signature carries the
                // void receipt, and the void verifies against this receipt.
                await (0, receipt_sealer_js_1.start)(sealer, { once: true });
                const files = (0, stored_zip_js_1.readReceiptBundle)((await officeBundle(a.record, signed.outcome)).bytes);
                strict_1.default.ok(files.voided, 'the bundle of a voided signature has no void');
                strict_1.default.equal((0, signature_receipt_js_1.voidVerdict)(files, files.voided, { rootKids: [root] }).ok, true);
                // A re-request after the void is a new point.
                strict_1.default.ok(await request(a.record, i.version));
            });
            await t.test('note 7 a void is never dated before the signature it voids', async () => {
                const a = await agreement('Backdated void');
                const i = await requested(a.record, await publish(a.record));
                const [signed] = await signNow(i);
                // One microsecond before the signature, still inside the 5 s
                // bound of the database clock.
                const early = (await f.pool.query(`SELECT platform.signature_time_text(occurred_at-interval '1 microsecond') AS at
                  FROM platform.signature_outcomes WHERE outcome_id=$1`, [signed.outcome])).rows[0].at;
                const commitVoid = (proposed) => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                    const requestId = (0, node_crypto_1.randomUUID)();
                    const terms = (await c.query('SELECT platform.signature_staff_terms($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS terms', [
                        tenantId,
                        environmentId,
                        staffDigest,
                        customer_link_fixture_js_1.company,
                        signLink.definitionId,
                        a.record,
                        null,
                        'void-signature',
                        signed.outcome,
                        f.realm.generation,
                        requestId,
                        'Signed by mistake',
                    ])).rows[0].terms;
                    strict_1.default.ok(terms, 'void terms');
                    const at = proposed ??
                        (await c.query('SELECT platform.signature_proposed_time() AS at')).rows[0].at;
                    const receipt = Buffer.from((0, canonicalize_js_1.canonicalize)({
                        ...terms.receipt,
                        receiptId: (0, node_crypto_1.randomUUID)(),
                        occurredAt: at,
                    }));
                    return (await c.query('SELECT platform.signature_staff_commit($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result', [
                        tenantId,
                        environmentId,
                        staffDigest,
                        JSON.stringify(terms),
                        null,
                        receipt,
                        null,
                        null,
                        requestId,
                    ])).rows[0].result;
                });
                strict_1.default.equal(await commitVoid(early), null, 'a void was dated before the signature it voids');
                strict_1.default.equal((await commitVoid(null))?.voided, true);
            });
            await t.test('a homeowner signs a change order through the same block', async () => {
                const record = await f.world.create(orderLocal, { name: 'Add a second outlet' }, { homeowner: f.morgan });
                const i = await requested(record.recordId, await publish(record.recordId, orderLocal, orderSheet.templateId), orderLink.definitionId);
                strict_1.default.equal((await signNow(i)).length, 1);
            });
        }
        finally {
            await sealerPool.end();
            await (0, promises_1.rm)(sealerDir, { recursive: true, force: true });
        }
    });
});
