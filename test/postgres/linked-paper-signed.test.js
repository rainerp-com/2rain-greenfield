"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-430 (estimate 300 s)
/**
 * PAPERS-LINKED-1: the customer's links use the same paper. The customer reads
 * the linked sections, their lines and the worked-out total, signs, and the
 * move that waits for it goes through; a section changed before the answer asks
 * for a new paper, one changed after leaves the signed copy as it was.
 */
const shared_names_js_1 = require("../../packages/canonical-model/src/shared-names.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const document_template_schema_js_1 = require("../../packages/canonical-model/src/document-template-schema.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const id = (suffix) => 'northstar.app:' + suffix;
const PARTY_NAME = id('field.party_name');
const WAITS = /Agree waits for the customer's signature on this version\. If it was signed before the last change or move, void that signature, make a new PDF and ask again\./u;
(0, node_test_1.default)('the customer reads, signs and answers a paper of linked records', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('linked-paper-signed', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        const live = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        const type = [...linked_paper_design_js_1.JOB.type, ...linked_paper_design_js_1.HIRE.type];
        const applied = (0, index_js_1.applyCustomizationPatches)(live, [{ kind: 'changeSet', patches: type }], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        // PAPER-NAMES-1: and the name of the customer, through the link.
        const signed = linked_paper_design_js_1.JOB.paper(applied.authored, {
            ...linked_paper_design_js_1.JOB.edit,
            fields: [...linked_paper_design_js_1.JOB.edit.fields, `${linked_paper_design_js_1.JOB.customer}>${PARTY_NAME}`],
        });
        const answered = linked_paper_design_js_1.HIRE.paper(applied.authored);
        // The owner names no stage to leave out, so each stands on the paper.
        const staged = linked_paper_design_js_1.HIRE.paper(applied.authored, {
            ...linked_paper_design_js_1.HIRE.edit,
            label: 'Every delivery',
            linked: { ...linked_paper_design_js_1.HIRE.edit.linked, leaveOutStages: [] },
        });
        await f.live({
            kind: 'changeSet',
            patches: [
                ...type,
                signed,
                answered,
                staged,
                {
                    kind: 'addDocumentField',
                    schemaVersion: 'northstar.document-field/v1',
                    type: 'signature',
                    entityId: linked_paper_design_js_1.JOB.entity,
                    fieldId: linked_paper_design_js_1.JOB.slot,
                    label: 'Customer signature',
                    source: { kind: 'template', templateId: signed.templateId },
                    consent: {
                        consentId: id('consent.custom_job'),
                        revision: 1,
                        locale: 'en-CA',
                        title: 'Job consent',
                        text: 'By typing my name and pressing Sign I agree to the attached document.',
                    },
                    order: 'sequential',
                    signers: [
                        {
                            position: 1,
                            roleId: id('signer.custom_job_customer'),
                            label: 'Customer',
                            party: { kind: 'contact', relationId: linked_paper_design_js_1.JOB.customer },
                            capacityLabel: 'Customer',
                        },
                    ],
                    completion: { kind: 'none' },
                },
                {
                    kind: 'guardMove',
                    entity: linked_paper_design_js_1.JOB.entity,
                    action: 'Agree',
                    requires: { kind: 'signed', field: linked_paper_design_js_1.JOB.slot },
                },
            ],
        });
        const targets = (await f.customize.service.targets()).customerLinkTargets ?? [];
        const [signLink, decideLink, stagedLink] = [
            (0, customer_link_js_1.draftCustomerLink)(targets, {
                kind: 'declareCustomerLink',
                revisionId: signed.revisionId,
                label: 'Sign the job',
                contactRelationId: linked_paper_design_js_1.JOB.customer,
                maximumLifetimeHours: 2,
                signatureFieldId: linked_paper_design_js_1.JOB.slot,
            }),
            (0, customer_link_js_1.draftCustomerLink)(targets, {
                kind: 'declareCustomerLink',
                revisionId: answered.revisionId,
                label: 'Answer the estimate',
                contactRelationId: linked_paper_design_js_1.HIRE.customer,
                maximumLifetimeHours: 2,
                approveOperationId: id('operation.custom_hire_action_agree'),
                declineOperationId: id('operation.custom_hire_action_decline'),
            }),
            (0, customer_link_js_1.draftCustomerLink)(targets, {
                kind: 'declareCustomerLink',
                revisionId: staged.revisionId,
                label: 'Show every delivery',
                contactRelationId: linked_paper_design_js_1.HIRE.customer,
                maximumLifetimeHours: 2,
                approveOperationId: id('operation.custom_hire_action_agree'),
                declineOperationId: id('operation.custom_hire_action_decline'),
            }),
        ];
        const draft = await f.customize.service.draft({ kind: 'changeSet', patches: [signLink, decideLink, stagedLink] }, 'visualBuilder');
        strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
        const told = JSON.stringify(draft.renderedDiff);
        strict_1.default.ok(told.includes('Agreed total'), told);
        strict_1.default.ok(!told.includes('field.custom_job_agreed_total'), told);
        strict_1.default.ok(told.includes('Stage of Delivery'), told);
        await f.customize.service.approve(draft.patchId);
        await f.customize.service.activate(draft.patchId);
        const grant = (permission, resource) => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const discloseOf = document_template_schema_js_1.customerDisclosePermission;
        /** Going live gave the right to show each field a link names. */
        const forbid = async (field) => {
            const { rowCount } = await f.pool.query('DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)', [tenantId, environmentId, discloseOf(field)]);
            strict_1.default.ok(rowCount, `nobody could show ${field}`);
        };
        for (const paper of [signed, answered])
            for (const field of (0, document_template_schema_js_1.templateFieldIds)(paper))
                await grant(discloseOf(field), field);
        for (const name of ['view', 'download', 'void-signature'])
            await grant('northstar.documents:permission.' + name, 'northstar.documents:resource.attachments');
        const { request, sign } = (0, signed_record_js_1.signerOf)(f);
        const arrange = async (design) => {
            const [local, part] = [design.entity, design.partEntity].map((one) => one.split(':entity.')[1]);
            const { recordId } = await f.world.create(local, { name: 'Gate', discount: '-30' }, { customer: f.morgan });
            const parts = [];
            for (const [index, [name, price]] of [
                ['Posts', '2400'],
                ['Frame', '1500'],
                ['Doors', '700'],
            ].entries()) {
                const made = await f.world.create(part, { name: name, position: String(index), price: price }, { [local.replace('custom_', '')]: recordId });
                await f.world.create(`${part}_lines`, { line_number: '1', what: `${name} part`, quantity: '2' }, { parent: made.recordId });
                parts.push(made.recordId);
            }
            return { local, part, record: recordId, parts };
        };
        const update = async (local, record, values) => {
            const { revision } = await f.world.read(local, record);
            const done = await f.world.invoke(`${local}_update`, {
                recordId: record,
                expectedRevision: revision,
                patch: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    id(`field.${local}_${name}`),
                    value,
                ])),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const agree = async (local, record) => {
            try {
                return (await f.world.invoke(`${local}_action_agree`, {
                    recordId: record,
                    expectedRevision: (await f.world.read(local, record)).revision,
                })).outcome;
            }
            catch (error) {
                return error.message;
            }
        };
        const publish = async (local, record, template) => (await f.publish(record, local, template)).versionId;
        const stored = async (version) => (await f.pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
              USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`, [version])).rows[0].bytes;
        await t.test('the total has its own permission, then the customer reads and signs it', async (one) => {
            const job = await arrange(linked_paper_design_js_1.JOB);
            const version = await publish(job.local, job.record, signed.templateId);
            const invite = await request(signLink.definitionId, job.record, version);
            await forbid(linked_paper_design_js_1.JOB.agreed);
            strict_1.default.equal((await f.read(invite.handle)).rows.length, 0, 'a figure nobody may disclose reaches the customer');
            await grant(discloseOf(linked_paper_design_js_1.JOB.agreed), linked_paper_design_js_1.JOB.agreed);
            const { rows } = await f.read(invite.handle);
            strict_1.default.equal(rows.length, 1, 'the customer reads the paper');
            const bytes = Buffer.from(rows[0].bytes);
            const text = (0, document_pdf_text_js_1.documentPdfText)(bytes);
            for (const words of [
                'Posts part',
                '2,400.00',
                '4,600.00',
                'Agreed total: 4,570.00',
            ])
                strict_1.default.ok(text.includes(words), `${words} in\n${text}`);
            strict_1.default.match(await agree(job.local, job.record), WAITS);
            // Renamed while the link is open: the same paper, still to be signed.
            const customer = await f.world.read('party', f.morgan);
            const was = String(customer.values[PARTY_NAME]);
            strict_1.default.ok(text.includes(`Customer · Party name: ${was}`), text);
            await update('party', f.morgan, { name: 'Maple Farm' });
            strict_1.default.ok(Buffer.from((await f.read(invite.handle)).rows[0].bytes).equals(bytes));
            await sign(invite);
            // A section changed after the signature: the signed copy is as it
            // was, and the move says that the paper no longer tells the job.
            await update(job.part, job.parts[2], { price: '900' });
            strict_1.default.ok((await stored(version)).equals(bytes));
            strict_1.default.match(await agree(job.local, job.record), WAITS, 'moved on a paper that no longer tells the job');
            strict_1.default.equal((await f.read(invite.handle)).rows.length, 1);
            const signatures = await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.signatures(view, {
                surfaceId: id(`surface.${job.local}_detail`),
                recordId: job.record,
                companyId: customer_link_fixture_js_1.company,
            }, []));
            strict_1.default.equal(signatures.lines[0].status, 'complete');
            strict_1.default.equal(signatures.lines[0].changedSince, true, 'the section says the record changed');
            const bundle = () => f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.signatureBundle(view, {
                surfaceId: id(`surface.${job.local}_detail`),
                recordId: job.record,
                companyId: customer_link_fixture_js_1.company,
            }, signatures.lines[0].outcomes[0].outcomeId, []));
            // Who sees all of it gets as far as the seal, which this test has not.
            await strict_1.default.rejects(bundle(), /has no verified seal/u);
            const read = (at) => f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`, [id(`permission.${job.part}_read`)]);
            // Who may not read the customer is told neither the paper's name nor
            // who signed it, and the database gives no bundle.
            const client = (at) => f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`, [id('permission.party_read')]);
            const told = () => f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.signatures(view, {
                surfaceId: id(`surface.${job.local}_detail`),
                recordId: job.record,
                companyId: customer_link_fixture_js_1.company,
            }, []));
            const lines = async () => {
                const { lines: seen, keptBack } = await told();
                // The place of a paper that is kept back is said, and nothing of it.
                strict_1.default.deepEqual(keptBack, seen.length ? undefined : [linked_paper_design_js_1.JOB.slot], 'who signed is told only of a paper that is not kept back');
                return seen;
            };
            one.after(() => client('NULL'));
            await client('clock_timestamp()');
            strict_1.default.deepEqual(await lines(), [], 'the signatures of a paper with an unseen name');
            await strict_1.default.rejects(bundle(), /record is unavailable/u);
            await client('NULL');
            strict_1.default.equal((await lines()).length, 1);
            // A right to a record all companies share, held in one of them, shows
            // nothing of it without the mark for names, and the names with it.
            const at = [tenantId, environmentId, f.principalId];
            const held = await f.pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id=$4
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL AND revoked_at IS NULL
              RETURNING role_id::text AS role`, [...at, customer_link_fixture_js_1.company]);
            strict_1.default.ok(held.rows.length);
            const back = () => f.pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id=NULL
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`, [...at, held.rows.map(({ role }) => role)]);
            one.after(back);
            await f.pool.query(`WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
               VALUES($1,$2,gen_random_uuid(),'demo-company-names') RETURNING role_id),
             given AS (INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,role_id,'northstar.app:permission.legal_entity_read','northstar.app:entity.legal_entity' FROM made)
             INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
               SELECT $1,$2,gen_random_uuid(),$3,role_id FROM made`, at);
            strict_1.default.deepEqual(await lines(), [], 'the signatures for a right held in one company');
            const names = [shared_names_js_1.SHARED_NAMES_PERMISSION_ID, shared_names_js_1.SHARED_NAMES_RESOURCE_ID];
            await grant(names[0], names[1]);
            strict_1.default.equal((await lines()).length, 1, 'with the mark for names');
            await f.pool.query('DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1', [names[0]]);
            await back();
            // Without the list itself the database does not give the signature.
            await read('clock_timestamp()');
            await strict_1.default.rejects(bundle(), /record is unavailable/u);
            await read('NULL');
            // Who may read the list, and whose role hides the total from them.
            const hides = one.mock.method(f.app.runtime.queryGateway, 'previewWithheldFields', () => Promise.resolve(new Set([linked_paper_design_js_1.JOB.agreed])));
            await strict_1.default.rejects(bundle(), /shows something you may not see/u, 'the signed copy tells a figure');
            strict_1.default.deepEqual(await lines(), [], 'nor who signed such a paper');
            hides.mock.restore();
            const again = await arrange(linked_paper_design_js_1.JOB);
            const next = await request(signLink.definitionId, again.record, await publish(again.local, again.record, signed.templateId));
            await sign(next);
            strict_1.default.equal(await agree(again.local, again.record), 'succeeded');
        });
        /** Asks for a signature on a new paper of a new job. */
        const invited = async () => {
            const job = await arrange(linked_paper_design_js_1.JOB);
            const invite = await request(signLink.definitionId, job.record, await publish(job.local, job.record, signed.templateId));
            return { ...job, invite };
        };
        /** The database stores no signature on a paper that is no longer true:
         * the paper is still read, the last step (`contact_sign`) gives nothing. */
        const notSigned = async ({ invite }, why) => {
            strict_1.default.equal((await f.read(invite.handle)).rows.length, 1, 'read');
            await strict_1.default.rejects(sign(invite), /^AssertionError.*: the contact signed$/u, why);
        };
        await t.test('a printed or counted change before the signature refuses it, and only such a one', async () => {
            const priced = await invited();
            await update(priced.part, priced.parts[0], { price: '1' });
            await notSigned(priced, 'price');
            // Put back, the paper says again what the job says.
            await update(priced.part, priced.parts[0], { price: '2400' });
            await sign(priced.invite);
            strict_1.default.equal(await agree(priced.local, priced.record), 'succeeded');
            const lined = await invited();
            await f.world.create(`${lined.part}_lines`, { line_number: '2', what: 'Late', quantity: '1' }, { parent: lined.parts[0] });
            await notSigned(lined, 'line');
            const grown = await invited();
            await f.world.create(grown.part, { name: 'Late', position: '9', price: '5' }, { job: grown.record });
            await notSigned(grown, 'new');
            // A remark stands on no paper and in no total.
            const remarked = await invited();
            await update(remarked.part, remarked.parts[0], {
                remark: 'Ask for the key',
            });
            await sign(remarked.invite);
            strict_1.default.equal(await agree(remarked.local, remarked.record), 'succeeded');
        });
        await t.test('a paper with parts left out is neither offered, nor sent, nor signed', async () => {
            const job = await arrange(linked_paper_design_js_1.JOB);
            const target = {
                surfaceId: id(`surface.${job.local}_detail`),
                recordId: job.record,
                companyId: customer_link_fixture_js_1.company,
            };
            const asStaff = f.app.runtime.entry.run.bind(f.app.runtime.entry);
            const make = (without) => asStaff({}, (view) => f.app.runtime.documents.generate(view, target, signed.templateId, (0, node_crypto_1.randomUUID)(), new AbortController().signal, undefined, without));
            const read = (at) => f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`, [id(`permission.${job.part}_read`)]);
            await read('clock_timestamp()');
            const asked = await make(null).then(() => strict_1.default.fail('made unasked'), (error) => error);
            // Where nobody can answer, as for an email, no paper is made.
            await strict_1.default.rejects(make(), /Only a whole paper can be sent/u);
            const part = await make(asked.ask.without);
            await read('NULL');
            strict_1.default.match(part.fileName, / \(parts left out\)\.pdf$/u);
            const access = () => asStaff({}, (view) => f.app.runtime.documents.contactAccess(view, target));
            const offered = await access();
            strict_1.default.deepEqual(offered.commands.find(({ definitionId }) => definitionId === signLink.definitionId).versions, [], 'a paper without its price is offered to send');
            strict_1.default.match(offered.notices.join(' '), /The newest PDF for “Sign the job” has parts left out/u);
            await strict_1.default.rejects(request(signLink.definitionId, job.record, part.versionId), /staff may request a signature/u, 'a signature on a paper without its price');
            // A whole one, made by somebody who may see it all, is.
            const whole = await publish(job.local, job.record, signed.templateId);
            const after = await access();
            strict_1.default.deepEqual(after.commands
                .find(({ definitionId }) => definitionId === signLink.definitionId)
                .versions.map((one) => one.id), [whole]);
            strict_1.default.equal(after.notices, undefined);
        });
        /** The customer opens a paper that they may answer. */
        const invite = async (record, version, link = decideLink) => {
            const choice = {
                action: 'issue',
                record,
                version,
                predecessor: null,
                company: customer_link_fixture_js_1.company,
                definition: link.definitionId,
            };
            const result = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                const review = await f.identity.review(c, f.staffSession, choice);
                return f.identity.confirm(c, f.staffSession, choice, review.deadline, review.reviewed, review.requestId);
            });
            const url = result.contactInvitation;
            const claims = f.identity.invitations.read(new URLSearchParams(new URL(url).hash.slice(1)).get('invite'), f.realm.origin);
            const handle = await f.redeem({ url, claims }, await f.account(f.morgan));
            strict_1.default.ok(handle, 'the customer opens the estimate');
            return { handle, grant: claims.grant };
        };
        await t.test('the estimate link answers the same paper', async () => {
            const approve = async ({ handle, grant: issued, }) => {
                const scope = [
                    tenantId,
                    environmentId,
                    (0, staff_protocol_js_1.digest)(handle),
                    f.realm.generation,
                    issued,
                ];
                const [yes, no] = [(0, node_crypto_1.randomBytes)(32), (0, node_crypto_1.randomBytes)(32)];
                await f.reader.query('SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)', [...scope, yes, no]);
                const { rows } = await f.pool.query('SELECT digest FROM platform.contact_grants WHERE grant_id=$1', [issued]);
                return (await f.reader.query('SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...scope, (0, node_crypto_1.randomUUID)(), 'approve', rows[0].digest, yes])).rows.length;
            };
            const stage = async (record) => Object.entries((await f.world.read('custom_hire', record)).values).find(([field]) => field.includes(':derived_state_field.'))?.[1];
            const stale = await arrange(linked_paper_design_js_1.HIRE);
            const offered = await invite(stale.record, await publish(stale.local, stale.record, answered.templateId));
            const quoted = await stage(stale.record);
            strict_1.default.ok(quoted, 'the record says its stage');
            await update(stale.part, stale.parts[0], { price: '9999' });
            strict_1.default.equal(await approve(offered).catch(() => 0), 0, 'a yes to a total that is no longer so');
            strict_1.default.equal(await stage(stale.record), quoted);
            const act = async (record, action) => {
                const { revision } = await f.world.read('custom_delivery', record);
                const done = await f.world.invoke(`custom_delivery_action_${action}`, {
                    recordId: record,
                    expectedRevision: revision,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            // Cancelled is not counted and not printed: the paper is wrong now.
            const dropped = await arrange(linked_paper_design_js_1.HIRE);
            const before = await invite(dropped.record, await publish(dropped.local, dropped.record, answered.templateId));
            await act(dropped.parts[0], 'cancel');
            strict_1.default.equal(await approve(before).catch(() => 0), 0, 'a yes to a cancelled delivery');
            const hire = await arrange(linked_paper_design_js_1.HIRE);
            const good = await invite(hire.record, await publish(hire.local, hire.record, answered.templateId));
            // Loaded counts as Planned does, and the paper prints no stage.
            await act(hire.parts[0], 'load');
            // A new one that is neither printed nor counted changes nothing.
            const late = await f.world.create(hire.part, { name: 'Late', position: '9', price: '300' }, { hire: hire.record });
            await act(late.recordId, 'cancel');
            const { rows } = await f.read(good.handle);
            strict_1.default.ok((0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes).includes('Agreed total: 4,570.00'));
            strict_1.default.equal(await approve(good).catch(() => 0), 1, 'a yes to a loaded delivery');
            strict_1.default.notEqual(await stage(hire.record), quoted);
        });
        await t.test('the stage beside a record reaches the customer only when that was agreed', async () => {
            const hire = await arrange(linked_paper_design_js_1.HIRE);
            const seen = await invite(hire.record, await publish(hire.local, hire.record, staged.templateId), stagedLink);
            const field = (0, linked_paper_design_js_1.stageField)(hire.part);
            await forbid(field);
            strict_1.default.equal((await f.read(seen.handle)).rows.length, 0, 'a stage nobody may disclose reaches the customer');
            await grant(discloseOf(field), field);
            const { rows } = await f.read(seen.handle);
            strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes), /Planned/u);
        });
    });
});
