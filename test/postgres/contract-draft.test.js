"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-269 (estimate 381 s)
/**
 * CONTRACT-DRAFT-1: a record type with a booked period and an amount, its
 * contract and the move that waits for the signature go live in one change,
 * drafted by `contractMembers`. The document prints the agreed times and the
 * amount, the customer reads exactly it, and the move follows the signature.
 * The passkey result is supplied, as in signed-move.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const stored_zip_js_1 = require("../../packages/postgres-provider/src/stored-zip.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const id = (suffix) => 'northstar.app:' + suffix;
const LOCAL = 'custom_field_jobs';
const JOB = id('entity.' + LOCAL);
const field = (local) => id(`field.${LOCAL}_${local}`);
const WAITS = "Agree waits for the customer's signature on this version. If it was signed before the last change or move, void that signature, make a new PDF and ask again.";
const choice = {
    title: 'Service agreement',
    text: 'We do the work named here at the times named here.',
    fields: [
        'Starts at',
        'Ends at',
        'Agreed price',
        'Currency',
        'Security deposit',
    ],
    number: null,
    signsAs: 'Customer',
    consentTitle: 'Service agreement consent',
    consentText: 'I agree to the terms of this service agreement.',
    slotName: 'Customer signature',
    action: 'Agree',
};
/** A second document of the same type, whose customer is shown the name. */
const named = {
    title: 'Completion note',
    text: '',
    fields: ['Name'],
    number: 'Name',
    signsAs: 'Customer',
    consentTitle: 'Completion note consent',
    consentText: 'I agree that the work named here is complete.',
    slotName: 'Completion signature',
    action: 'Finish',
};
(0, node_test_1.default)('one change makes a record, its contract and the wait for the signature (CONTRACT-DRAFT-1)', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('contract-draft', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        // Its IDs follow from its own names, not from what else is live.
        const live = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        const booked = (0, index_js_1.draftBookedRecord)(live, {
            label: 'Field jobs',
            customer: { target: id('entity.party'), label: 'Customer' },
            booked: { newLabel: 'Vehicles' },
        });
        const type = [
            ...booked.patches.map((m) => m.kind === 'addLink' && m.entity === JOB
                ? { ...m, recipientScope: 'tenantShared' }
                : m.kind === 'addRecordType' && m.label === 'Field jobs'
                    ? {
                        ...m,
                        fields: [
                            ...m.fields,
                            {
                                label: 'Agreed price',
                                type: 'money',
                                currency: { kind: 'stored', fieldLabel: 'Currency' },
                            },
                            {
                                label: 'Security deposit',
                                type: 'money',
                                currency: { kind: 'fixed', code: 'USD' },
                            },
                        ],
                    }
                    : m),
            {
                kind: 'declareLifecycle',
                entity: JOB,
                initial: 'Draft',
                states: [
                    { label: 'Draft' },
                    { label: 'Agreed' },
                    { label: 'Finished' },
                ],
                transitions: [
                    { label: 'Agree', from: 'Draft', to: 'Agreed' },
                    { label: 'Finish', from: 'Agreed', to: 'Finished' },
                ],
            },
        ];
        const applied = (0, index_js_1.applyCustomizationPatches)(live, [{ kind: 'changeSet', patches: type }], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        const plan = await f.customize.service.nextConsentRevision((0, index_js_1.contractConsentId)(applied.authored, JOB, choice), 0);
        strict_1.default.ok(plan, 'the server names the consent revision');
        const contract = (0, index_js_1.contractMembers)(applied.authored, JOB, choice, plan.next);
        const second = (0, index_js_1.applyCustomizationPatches)(live, [
            {
                kind: 'changeSet',
                patches: [...type, ...contract],
            },
        ], undefined, true);
        strict_1.default.ok(second.status === 'applied', JSON.stringify(second));
        const completion = (0, index_js_1.contractMembers)(second.authored, JOB, named, 1);
        await f.live({
            kind: 'changeSet',
            patches: [...type, ...contract, ...completion],
        });
        strict_1.default.ok((0, index_js_1.matchesContract)(applied.authored, JOB, contract));
        const grant = (permission, resource) => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const disclose = (local) => grant(field(local).replace(':field.', ':permission.customer_disclose_'), field(local));
        for (const local of [
            // Not the name: nobody chose to print it, so nothing asks for it.
            'starts_at',
            'ends_at',
            'agreed_price',
            'currency',
            'security_deposit',
        ])
            await disclose(local);
        for (const name of ['view', 'download'])
            await grant('northstar.documents:permission.' + name, 'northstar.documents:resource.attachments');
        const [template, , link] = contract;
        const { request, sign } = (0, signed_record_js_1.signerOf)(f);
        const at = (civil) => ({
            schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
            civil,
        });
        const record = (await f.world.create(LOCAL, {
            name: 'Roof repair',
            currency: 'CAD',
            agreed_price: '1450.25',
            security_deposit: '300',
            starts_at: at('2027-03-08T09:30'),
            ends_at: at('2027-03-09T17:00'),
        }, { customer: f.morgan })).recordId;
        const move = async (action) => {
            try {
                return (await f.world.invoke(`${LOCAL}_action_${action}`, {
                    recordId: record,
                    expectedRevision: (await f.world.read(LOCAL, record)).revision,
                })).outcome;
            }
            catch (error) {
                return error.message;
            }
        };
        const agree = () => move('agree');
        /** The stored receipt, byte for byte what "Download signed receipt"
         * packs as receipt.json (contact-http.ts, `receipt-bundle`). */
        const downloaded = async (invited) => {
            const { rows } = await f.reader.query('SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,true)', [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)(invited.handle),
                f.realm.generation,
                invited.grant,
            ]);
            const packed = (0, stored_zip_js_1.readReceiptBundle)((0, stored_zip_js_1.writeReceiptBundle)({
                pdf: Buffer.from('%PDF-'),
                receipt: rows.find((row) => row.kind === 'signed').receipt,
                seals: [],
                keys: [],
                verifyText: '',
            }));
            return packed.receipt.toString('utf8');
        };
        const recordNamed = (receipt) => JSON.parse(receipt).record
            .displayId;
        const version = (await f.publish(record, LOCAL, template.templateId))
            .versionId;
        const invite = await request(link.definitionId, record, version);
        await t.test('a printed time without its own permission shows the customer nothing', async () => {
            const withdrawn = await f.pool.query('DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) RETURNING 1', [
                tenantId,
                environmentId,
                field('starts_at').replace(':field.', ':permission.customer_disclose_'),
            ]);
            strict_1.default.ok(withdrawn.rowCount, 'the time had its own permission');
            strict_1.default.equal((await f.read(invite.handle)).rows.length, 0);
            await disclose('starts_at');
        });
        await t.test('the customer reads the agreed times, the amount and its currency, and signs', async () => {
            strict_1.default.equal(await agree(), WAITS, 'unsigned');
            const { rows } = await f.read(invite.handle);
            strict_1.default.equal(rows.length, 1, 'the customer reads the document');
            const printed = (0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes);
            for (const words of [
                'Service agreement',
                choice.text,
                'Starts at: March 8, 2027, 09:30 UTC-06:00 America/Edmonton',
                'Ends at: March 9, 2027, 17:00 UTC-06:00 America/Edmonton',
                'Agreed price: 1,450.25',
                'Currency: CAD',
                'Security deposit (USD): 300',
            ])
                strict_1.default.ok(printed.includes(words), `${words} in:\n${printed}`);
            strict_1.default.ok(!printed.includes('Roof repair'), 'the customer reads a name nobody chose to print');
            strict_1.default.equal(await agree(), WAITS, 'read, not signed');
            await sign(invite);
            strict_1.default.equal(await agree(), 'succeeded');
        });
        await t.test('the downloaded receipt names the record only when its name was chosen', async () => {
            const receipt = await downloaded(invite);
            strict_1.default.ok(!receipt.includes('Roof repair'), 'the receipt gives the customer a name nobody chose');
            strict_1.default.equal(recordNamed(receipt), record);
            const [note, , noteLink] = completion;
            await disclose('name');
            strict_1.default.ok(!(await downloaded(invite)).includes('Roof repair'), 'a stored receipt changed');
            const printed = (await f.publish(record, LOCAL, note.templateId))
                .versionId;
            const asked = await request(noteLink.definitionId, record, printed);
            await sign(asked);
            strict_1.default.equal(recordNamed(await downloaded(asked)), 'Roof repair', 'a chosen name is missing from the receipt');
            strict_1.default.equal(await move('finish'), 'succeeded');
        });
    });
});
