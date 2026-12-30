"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-729 (estimate 420 s)
/**
 * BATCH-278: PAPER-NAMES-1 with LINK-SET-LATER-S3. A paper that prints the name
 * of a record's customer leaves "Change customer" open. Through a customer's
 * link that name still needs its own right, and a paper of the customer before
 * is neither offered nor opened. Words and amounts are test data only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_template_schema_js_1 = require("../../packages/canonical-model/src/document-template-schema.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_shop_js_1 = require("../helpers/link-later-shop.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const paper_names_design_js_1 = require("../helpers/paper-names-design.js");
const NAME = 'northstar.app:field.party_name';
(0, node_test_1.default)('a paper with the customer’s name: his right, and only his paper', { timeout: 900_000 }, () => (0, customer_link_fixture_js_1.withCustomerLink)('batch-278-paper-later', async (f) => {
    const own = (kind, name) => `northstar.app:${kind}.${f.local}_${name}`;
    const card = `northstar.app:entity.${f.local}`;
    const customer = own('relation', 'customer');
    await f.live({
        kind: 'addLink',
        entity: card,
        target: 'northstar.app:entity.party',
        label: 'Customer',
        required: false,
    });
    const paper = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: 'northstar.app:template.custom_named_sheet',
        revisionId: 'northstar.app:revision.custom_named_sheet_1',
        previousRevisionId: null,
        entityId: card,
        label: 'Sheet with a name',
        documentKind: 'workOrder',
        headerQueryId: `northstar.app:query.${f.local}_get`,
        identityFieldId: own('field', 'name'),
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
            { kind: 'field', label: 'Progress', fieldId: own('field', 'name') },
            {
                kind: 'field',
                label: 'Customer · Name',
                fieldId: NAME,
                via: [
                    {
                        relationId: customer,
                        queryId: 'northstar.app:query.party_list',
                    },
                ],
            },
        ],
        pageNumbers: true,
    };
    await f.live(paper);
    const link = (0, customer_link_js_1.draftCustomerLink)((await f.customize.service.targets()).customerLinkTargets ?? [], {
        kind: 'declareCustomerLink',
        revisionId: paper.revisionId,
        label: 'Named sheet',
        contactRelationId: own('relation', 'recipient'),
        maximumLifetimeHours: 2,
    });
    await f.live(link);
    // The paper is there first: the choice is still offered, and taken.
    await f.live((0, link_later_change_js_1.mayChange)(f.local, ['customer']));
    const sheet = (await f.world.create(f.local, { name: 'Pump 4' }, { recipient: f.morgan, customer: f.morgan })).recordId;
    const publish = async () => (await f.publish(sheet, f.local, paper.templateId)).versionId;
    const send = (version) => f.staffAction('issue', sheet, version, null, customer_link_fixture_js_1.company, link.definitionId);
    const text = async (versionId) => (0, document_pdf_text_js_1.documentPdfText)((await f.pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                 USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`, [versionId])).rows[0].bytes);
    const right = (revoked) => f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked} WHERE permission_id=$1`, [(0, document_template_schema_js_1.customerDisclosePermission)(NAME)]);
    await f.enroll(sheet, 'enroll-start', customer_link_fixture_js_1.company, link.definitionId);
    const forMorgan = await publish();
    strict_1.default.match(await text(forMorgan), /Customer · Name: Morgan Ellison/u);
    strict_1.default.ok((await right('clock_timestamp()')).rowCount);
    await strict_1.default.rejects(send(forMorgan), 'a name nobody may show a customer went out');
    await right('NULL');
    const invitation = await send(forMorgan);
    const token = new URLSearchParams(new URL(invitation.contactInvitation).hash.slice(1)).get('invite');
    const handle = await f.redeem({
        url: invitation.contactInvitation,
        claims: f.identity.invitations.read(token, f.realm.origin),
    }, await f.account(f.morgan));
    strict_1.default.ok(handle);
    strict_1.default.equal((await f.read(handle)).rows.length, 1);
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (_actor, body) => f.app.runtime.entry.run({}, body),
        gateway: f.app.runtime.linkChanges,
    });
    const at = pages.ask(f.local, 'customer', sheet, f.taylor, customer_link_fixture_js_1.company);
    const seen = await pages.look(at);
    strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
    const { stops, papers } = seen;
    strict_1.default.deepEqual({ stops, papers }, { stops: 1, papers: 1 });
    strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
    strict_1.default.equal((await f.read(handle)).rows.length, 0, 'the paper of the customer before is opened');
    await strict_1.default.rejects(send(forMorgan));
    const forTaylor = await publish();
    strict_1.default.match(await text(forTaylor), /Customer · Name: Taylor Brooks/u);
    await right('clock_timestamp()');
    await strict_1.default.rejects(send(forTaylor), 'the name of the new customer went out without the right');
    await right('NULL');
    strict_1.default.ok((await send(forTaylor)).contactInvitation);
}));
(0, node_test_1.default)('an order whose paper names its customer goes to another one', { timeout: 900_000 }, async () => {
    const s = await (0, link_later_shop_js_1.openLinkLaterShop)('batch-278-named-order', [
        ...link_later_shop_js_1.SHOP_STEPS,
        {
            name: 'An order paper with the customer’s name',
            draft: (authored) => (0, document_template_draft_js_1.draftDocumentTemplate)((0, paper_names_design_js_1.paperTargets)(authored), {
                kind: 'addDocumentTemplateRevision',
                entity: (0, link_later_shop_js_1.entity)(link_later_shop_js_1.ORDERS),
                templateEdit: {
                    label: 'Order paper',
                    documentKind: 'workOrder',
                    identityField: (0, link_later_shop_js_1.field)(`${link_later_shop_js_1.ORDERS}_name`),
                    fields: [
                        (0, link_later_shop_js_1.field)(`${link_later_shop_js_1.ORDERS}_name`),
                        (0, paper_names_design_js_1.via)((0, link_later_shop_js_1.relation)(`${link_later_shop_js_1.ORDERS}_customer`), NAME),
                    ],
                    format: { currency: 'CAD' },
                },
            }),
        },
    ]);
    const { prices: p, pages } = s;
    const maple = await s.party('Maple Farm');
    const oak = await s.party('Oak Hill');
    const bolt = await p.item('Bolt', { price_cad: '11' });
    await p.priceList('A', {
        of: bolt,
        prices: [['1', '9']],
        customers: [maple, oak],
    });
    await p.priceList('B', {
        of: bolt,
        priority: '20',
        prices: [['1', '8.5']],
        customers: [maple],
    });
    const id = await p.order(maple, '2026-07-02');
    const line = await p.line(id, bolt, '12');
    strict_1.default.deepEqual((await p.shown(line)).slice(0, 2), ['8.50', '102.00']);
    const at = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
    const seen = await pages.look(at);
    strict_1.default.deepEqual((0, link_later_world_js_1.effects)(seen).Customer, [
        'Maple Farm (K-1)',
        'Oak Hill (K-2)',
    ]);
    strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'changed');
    strict_1.default.deepEqual((await p.shown(line)).slice(0, 2), ['9.00', '108.00']);
    strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, id, 'customer'), oak);
    strict_1.default.ok(await s.read(link_later_shop_js_1.LINES, line));
});
