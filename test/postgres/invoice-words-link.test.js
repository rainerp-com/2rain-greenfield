"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-182 (estimate 440 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL, the customer's link: the words drafted by the
 * button and the one a person corrected are what the customer reads in the
 * invoice behind their own link, and they stay as they were issued.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const invoice_words_fixture_js_1 = require("../helpers/invoice-words-fixture.js");
(0, node_test_1.default)('the customer reads the words, corrected ones too, through their own link', { timeout: 900_000 }, () => (0, customer_link_fixture_js_1.withCustomerLink)('invoice-words-link', async (f) => {
    // The same application, for customers the business keeps as contacts and
    // without books: posting is proved elsewhere.
    const party = (0, invoice_words_fixture_js_1.id)('entity', 'party');
    const types = JSON.parse(JSON.stringify((0, invoice_words_fixture_js_1.invoiceWordsTypes)().filter((change) => change.kind !== 'declareOpenItemPosting' &&
        !(change.kind === 'addRecordType' &&
            change.label === 'Client'))).replaceAll(`"target":"${(0, invoice_words_fixture_js_1.entity)('client')}"`, `"target":"${party}","recipientScope":"tenantShared"`));
    await f.live({ kind: 'changeSet', patches: types });
    const targets = await f.customize.service.targets();
    const mapping = targets.lineBilling.filter((t) => t.source === (0, invoice_words_fixture_js_1.entity)('order'));
    strict_1.default.equal(mapping.length, 1);
    await f.live({
        kind: 'changeSet',
        patches: [
            (0, index_js_2.draftLineBilling)(mapping, (0, index_js_2.lineBillingKey)(mapping[0]), 'Bill lines')
                .member,
            (0, invoice_words_fixture_js_1.invoiceTemplate)(),
        ],
    });
    const link = (0, customer_link_js_1.draftCustomerLink)((await f.customize.service.targets()).customerLinkTargets ?? [], {
        kind: 'declareCustomerLink',
        revisionId: (0, invoice_words_fixture_js_1.invoiceTemplate)().revisionId,
        label: 'Invoice link',
        contactRelationId: (0, invoice_words_fixture_js_1.relation)('invoice_client'),
        maximumLifetimeHours: 2,
    });
    await f.live(link);
    for (const disclosed of [
        (0, invoice_words_fixture_js_1.field)('invoice_name'),
        (0, invoice_words_fixture_js_1.field)('invoice_lines_item'),
    ])
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
           ON CONFLICT DO NOTHING`, [
            f.staff.tenantId,
            f.staff.environmentId,
            f.principalId,
            disclosed.replace(':field.', ':permission.customer_disclose_'),
            disclosed,
        ]);
    const { world } = f;
    const product = async (name, code) => {
        const made = await world.invoke('custom_product_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: {},
            values: {
                [(0, invoice_words_fixture_js_1.field)('product_name')]: name,
                [(0, invoice_words_fixture_js_1.field)('product_code')]: code,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return made.readBack.recordId;
    };
    const order = await world.create('custom_order', { name: 'Order 1', currency: 'CAD' }, { client: f.morgan });
    for (const [k, name, code, amount] of [
        ['1', 'Blue chair', 'CH-1', '40'],
        ['2', 'Oak table', 'TB-2', '100'],
    ])
        await world.create('custom_order_lines', { line_number: k, quantity: '1', amount }, { parent: order.recordId, product: await product(name, code) });
    const billed = await world.invoke('custom_order_invoice_generate', {
        recordId: order.recordId,
        expectedRevision: order.revision,
    });
    strict_1.default.equal(billed.outcome, 'succeeded', JSON.stringify(billed));
    const { documentId } = billed.capabilityResult;
    const lines = async () => (await f.pool.query(`SELECT record_id::text AS id, revision::int AS revision
               FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, invoice_words_fixture_js_1.entity)('invoice_lines'))}
              WHERE ${(0, storage_js_1.physicalNameFor)('column', `${(0, invoice_words_fixture_js_1.relation)('invoice_lines_parent')}/target-record-id`)}=$1
                AND archived_at IS NULL
              ORDER BY ${(0, storage_js_1.physicalNameFor)('column', (0, invoice_words_fixture_js_1.field)('invoice_lines_amount'))}`, [documentId])).rows;
    const [chair] = await lines();
    const corrected = await world.invoke('custom_invoice_lines_update', {
        recordId: chair.id,
        expectedRevision: chair.revision,
        patch: { [(0, invoice_words_fixture_js_1.field)('invoice_lines_item')]: 'Blue chair for the hall' },
    });
    strict_1.default.equal(corrected.outcome, 'succeeded');
    const issued = await world.invoke('custom_invoice_action_issue', {
        recordId: documentId,
        expectedRevision: 1,
        arguments: {
            total: '140',
            lineSetDigest: (0, index_js_1.openItemLineSetDigest)((await lines()).map((l) => ({
                recordId: l.id,
                revision: l.revision,
            }))),
        },
    });
    strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
    const { versionId } = await f.publish(documentId, 'custom_invoice', invoice_words_fixture_js_1.TEMPLATE);
    await f.enroll(documentId, 'enroll-start', customer_link_fixture_js_1.company, link.definitionId);
    const invitation = await f.staffAction('issue', documentId, versionId, null, customer_link_fixture_js_1.company, link.definitionId);
    const token = new URLSearchParams(new URL(invitation.contactInvitation).hash.slice(1)).get('invite');
    const handle = await f.redeem({
        url: invitation.contactInvitation,
        claims: f.identity.invitations.read(token, f.realm.origin),
    }, await f.account(f.morgan));
    strict_1.default.ok(handle, 'the customer could not open their link');
    const { rows } = await f.read(handle);
    strict_1.default.equal(rows[0].version, versionId);
    const text = (0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes);
    strict_1.default.match(text, /Blue chair for the hall/u);
    strict_1.default.match(text, /Oak table \(TB-2\)/u);
}));
