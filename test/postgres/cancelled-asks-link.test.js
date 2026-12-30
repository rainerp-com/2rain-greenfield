"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-796 (estimate 200 s)
/**
 * CANCELLED-ASKS-1: what a customer's own page asks. A quote is sent to be
 * approved and an order form to be signed. Dropped, neither page asks for an
 * answer any more, and the answer would be refused; the record of another
 * customer goes on asking.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const contact_http_js_1 = require("../../apps/api/src/contact-http.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const signed_design_js_1 = require("../helpers/signed-design.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const id = (suffix) => 'northstar.app:' + suffix;
const QUOTE = 'custom_offer_sheet';
const FORM = 'custom_order_form';
(0, node_test_1.default)('CANCELLED-ASKS-1: the customer of a dropped record is asked for nothing', { timeout: 900_000 }, async () => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('cancelled-asks-link', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        const quote = (0, signed_design_js_1.signedDesign)(QUOTE, 'Offer Sheet', false);
        const form = (0, signed_design_js_1.signedDesign)(FORM, 'Order Form', false);
        const droppable = (local, from, more = []) => ({
            kind: 'extendLifecycle',
            entity: id('entity.' + local),
            states: [{ label: 'Dropped' }],
            transitions: [
                { label: 'Drop', from, to: 'Dropped', cancels: true },
                { label: 'Take up again', from: 'Dropped', to: from },
                ...more,
            ],
        });
        // The quote is approved on its link, the form is signed; no move waits.
        await f.live({
            kind: 'changeSet',
            patches: [
                ...quote.patches.slice(0, -2),
                // A link's two answers leave the first stage.
                droppable(QUOTE, 'Quote', [
                    { label: 'Refuse', from: 'Quote', to: 'Closed' },
                ]),
                ...form.patches.slice(0, -1),
                droppable(FORM, 'Offered'),
            ],
        });
        const targets = (await f.customize.service.targets()).customerLinkTargets ?? [];
        const decide = (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: quote.revisionId,
            label: 'Approve offer',
            contactRelationId: quote.customer,
            maximumLifetimeHours: 2,
            approveOperationId: id(`operation.${QUOTE}_action_accept_at_once`),
            declineOperationId: id(`operation.${QUOTE}_action_refuse`),
        });
        const signing = (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: form.revisionId,
            label: 'Send for signature',
            contactRelationId: form.customer,
            maximumLifetimeHours: 2,
            signatureFieldId: form.slot,
        });
        // READ-LINK-90-1: the same question, on a link that stays readable.
        const readable = (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: quote.revisionId,
            label: 'Approve and keep',
            contactRelationId: quote.customer,
            maximumLifetimeHours: 2,
            maximumLifetimeDays: 14,
            readableDays: 90,
            approveOperationId: id(`operation.${QUOTE}_action_accept_at_once`),
            declineOperationId: id(`operation.${QUOTE}_action_refuse`),
        });
        await f.live({ kind: 'changeSet', patches: [decide, signing, readable] });
        for (const [permission, resource] of [
            ...[...quote.printed, ...form.printed].map((field) => [
                field.replace(':field.', ':permission.customer_disclose_'),
                field,
            ]),
            ...['view', 'download', 'void-signature'].map((name) => [
                'northstar.documents:permission.' + name,
                'northstar.documents:resource.attachments',
            ]),
        ])
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const move = async (local, recordId, action) => {
            const done = await f.world.invoke(`${local}_action_${action}`, {
                recordId,
                expectedRevision: (await f.world.read(local, recordId)).revision,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const offered = async (local, name) => {
            const { recordId } = await f.world.create(local, { name }, { customer: f.morgan });
            if (local === FORM)
                await move(local, recordId, 'offer');
            return recordId;
        };
        const sheet = async (local, recordId) => (await f.publish(recordId, local, (local === QUOTE ? quote : form).templateId)).versionId;
        const scope = (i) => [
            tenantId,
            environmentId,
            (0, staff_protocol_js_1.digest)(i.handle),
            f.realm.generation,
            i.grant,
        ];
        // The quote's own link, issued by a person.
        const send = async (record, definition = decide.definitionId) => {
            const version = await sheet(QUOTE, record);
            const result = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, async (c) => {
                const choice = {
                    action: 'issue',
                    record,
                    version,
                    predecessor: null,
                    company: customer_link_fixture_js_1.company,
                    definition,
                };
                const review = await f.identity.review(c, f.staffSession, choice);
                return f.identity.confirm(c, f.staffSession, choice, review.deadline, review.reviewed, review.requestId);
            });
            strict_1.default.ok(result.contactInvitation);
            const claims = f.identity.invitations.read(new URLSearchParams(new URL(result.contactInvitation).hash.slice(1)).get('invite'), f.realm.origin);
            const handle = await f.redeem({ url: result.contactInvitation, claims }, await f.account(f.morgan));
            strict_1.default.ok(handle);
            return { handle, grant: claims.grant };
        };
        /** What stands beside the question on the quote's page. */
        const asks = async (i) => (await f.reader.query('SELECT task FROM platform.contact_task($1,$2,$3,$4,$5)', scope(i))).rows[0].task.link?.asks ?? 'the answer';
        const mine = await offered(QUOTE, 'Mine');
        const other = await offered(QUOTE, 'Beside it');
        const sent = await send(mine);
        const beside = await send(other);
        strict_1.default.equal(await asks(sent), 'the answer');
        await move(QUOTE, mine, 'drop');
        strict_1.default.equal(await asks(sent), 'over', 'the customer of a dropped record is still asked for an answer');
        strict_1.default.equal(await asks(beside), 'the answer');
        // Taken up again it is a later version: a new link asks for it.
        await move(QUOTE, mine, 'take_up_again');
        strict_1.default.equal(await asks(sent), 'changed');
        strict_1.default.equal(await asks(await send(mine)), 'the answer');
        // BATCH-281: a link that stays readable for 90 days says it too. The paper
        // can be read, and there is nothing to press.
        const kept = await offered(QUOTE, 'Kept to read');
        const days = await send(kept, readable.definitionId);
        const server = (0, node_http_1.createServer)((0, contact_http_js_1.contactHandler)(f.realm, f.reader, () => Promise.reject(new Error('no passkey here'))));
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        const page = (i) => new Promise((resolve, reject) => {
            (0, node_http_1.request)({
                host: '127.0.0.1',
                port: server.address().port,
                path: '/task/' + i.grant,
                headers: {
                    host: new URL(f.realm.origin).host,
                    cookie: '__Host-contact-session=' + i.handle,
                },
            }, (res) => {
                let text = '';
                res.setEncoding('utf8');
                res.on('data', (part) => (text += part));
                res.on('end', () => {
                    resolve(text);
                });
            })
                .on('error', reject)
                .end();
        });
        try {
            const open = await page(days);
            strict_1.default.match(open, /You can answer until/u);
            strict_1.default.match(open, /value="approve"/u);
            const paper = (await f.read(days.handle)).rows[0]?.bytes;
            strict_1.default.ok(paper);
            await move(QUOTE, kept, 'drop');
            strict_1.default.equal(await asks(days), 'over');
            const shut = await page(days);
            strict_1.default.match(shut, /This no longer waits for your answer/u);
            strict_1.default.match(shut, /You read it as it was sent/u);
            strict_1.default.doesNotMatch(shut, /value="(?:approve|decline)"|You can answer until/u, 'a dropped quote still offers its two answers');
            strict_1.default.deepEqual((await f.read(days.handle)).rows[0]?.bytes, paper);
            // The link of one day says it at once too.
            const short = await offered(QUOTE, 'One day');
            const brief = await send(short);
            await move(QUOTE, short, 'drop');
            const said = await page(brief);
            strict_1.default.match(said, /This no longer waits for your answer/u);
            strict_1.default.doesNotMatch(said, /value="(?:approve|decline)"/u);
        }
        finally {
            server.closeAllConnections();
            await new Promise((closed) => server.close(closed));
        }
        // The form's signature.
        const { request, sign } = (0, signed_record_js_1.signerOf)(f);
        const status = async (i) => (await f.reader.query('SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context', scope(i))).rows[0].context.status;
        const paper = await offered(FORM, 'To sign');
        const toSign = await request(signing.definitionId, paper, await sheet(FORM, paper));
        const signed = await offered(FORM, 'Signed first');
        const done = await request(signing.definitionId, signed, await sheet(FORM, signed));
        strict_1.default.equal(await status(toSign), 'open');
        const section = async (recordId) => {
            const target = {
                surfaceId: id(`surface.${FORM}_detail`),
                recordId,
                companyId: customer_link_fixture_js_1.company,
            };
            return (0, surface_runtime_js_1.renderSignaturesSection)(await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.signatures(view, target, [])), target, undefined);
        };
        strict_1.default.match(await section(paper), /Awaiting signature/u);
        await move(FORM, paper, 'drop');
        strict_1.default.equal(await status(toSign), 'changed', 'the customer of a dropped record is still asked to sign');
        const over = await section(paper);
        strict_1.default.match(over, /Not signed\. This record is cancelled, so no signature is asked for\./u);
        strict_1.default.doesNotMatch(over, /Awaiting signature|Request the signature/u);
        // What was signed stays signed after the record is dropped.
        await sign(done);
        await move(FORM, signed, 'drop');
        strict_1.default.equal(await status(done), 'complete');
        strict_1.default.match(await section(signed), /Signed v1/u);
    });
});
