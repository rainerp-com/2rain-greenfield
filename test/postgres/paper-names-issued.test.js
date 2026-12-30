"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-683 (estimate 200 s)
/**
 * PAPER-NAMES-1 on PostgreSQL, an issued invoice: printed after the customer
 * was renamed it says the name of the day it was issued, by the change
 * documents; a draft says today's. The customer's link names the field, needs
 * its own right, and shows what stood on the paper when it was made.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_template_schema_js_1 = require("../../packages/canonical-model/src/document-template-schema.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const invoice_words_fixture_js_1 = require("../helpers/invoice-words-fixture.js");
const NAME = (0, invoice_words_fixture_js_1.id)('field', 'party_name');
const paper = () => {
    const plain = (0, invoice_words_fixture_js_1.invoiceTemplate)();
    return {
        ...plain,
        layout: [
            plain.layout[0],
            {
                kind: 'field',
                fieldId: NAME,
                label: 'Client · Name',
                via: [
                    {
                        relationId: (0, invoice_words_fixture_js_1.relation)('invoice_client'),
                        queryId: (0, invoice_words_fixture_js_1.id)('query', 'party_list'),
                    },
                ],
            },
            ...[
                [(0, invoice_words_fixture_js_1.field)('site_name'), 'Site · Name'],
                [(0, invoice_words_fixture_js_1.field)('site_opened'), 'Site · Opened'],
                [(0, invoice_words_fixture_js_1.field)('site_place'), 'Site · Place'],
            ].map(([fieldId, label]) => ({
                kind: 'field',
                fieldId,
                label,
                via: [
                    {
                        relationId: (0, invoice_words_fixture_js_1.relation)('invoice_site'),
                        queryId: (0, invoice_words_fixture_js_1.id)('query', 'custom_site_list'),
                    },
                ],
            })),
            {
                kind: 'field',
                fieldId: NAME,
                label: 'Site · Keeper · Name',
                via: [
                    {
                        relationId: (0, invoice_words_fixture_js_1.relation)('invoice_site'),
                        queryId: (0, invoice_words_fixture_js_1.id)('query', 'custom_site_list'),
                    },
                    {
                        relationId: (0, invoice_words_fixture_js_1.relation)('site_keeper'),
                        queryId: (0, invoice_words_fixture_js_1.id)('query', 'party_list'),
                    },
                ],
            },
            ...plain.layout.slice(1).map((block) => ({
                ...block,
                columns: [
                    ...block.columns,
                    {
                        fieldId: (0, invoice_words_fixture_js_1.id)('field', 'item_name'),
                        label: 'Part · Name',
                        via: [
                            {
                                relationId: (0, invoice_words_fixture_js_1.relation)('invoice_lines_part'),
                                queryId: (0, invoice_words_fixture_js_1.id)('query', 'item_list'),
                            },
                        ],
                    },
                ],
            })),
        ],
    };
};
/** Where the work was done, and who looks after the place. */
const SITE = [
    {
        kind: 'addLink',
        entity: (0, invoice_words_fixture_js_1.entity)('invoice_lines'),
        label: 'Part',
        target: (0, invoice_words_fixture_js_1.id)('entity', 'item'),
        required: false,
    },
    {
        kind: 'addRecordType',
        label: 'Site',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: (0, invoice_words_fixture_js_1.entity)('site') },
        fieldId: (0, invoice_words_fixture_js_1.field)('site_opened'),
        label: 'Opened',
        required: false,
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    },
    {
        kind: 'addAddressField',
        schemaVersion: 'v6',
        entity: (0, invoice_words_fixture_js_1.entity)('site'),
        fieldId: (0, invoice_words_fixture_js_1.field)('site_place'),
        label: 'Place',
        required: false,
    },
    {
        kind: 'addLink',
        entity: (0, invoice_words_fixture_js_1.entity)('site'),
        label: 'Keeper',
        target: (0, invoice_words_fixture_js_1.id)('entity', 'party'),
        required: false,
    },
    {
        kind: 'addLink',
        entity: (0, invoice_words_fixture_js_1.entity)('invoice'),
        label: 'Site',
        target: (0, invoice_words_fixture_js_1.entity)('site'),
        required: false,
    },
];
(0, node_test_1.default)('an issued invoice prints the name of the day it was issued, also to the customer', { timeout: 900_000 }, (t) => (0, customer_link_fixture_js_1.withCustomerLink)('paper-names-issued', async (f) => {
    const party = (0, invoice_words_fixture_js_1.id)('entity', 'party');
    const types = JSON.parse(JSON.stringify((0, invoice_words_fixture_js_1.invoiceWordsTypes)().filter((change) => change.kind !== 'declareOpenItemPosting' &&
        // The invoice alone: what drafts one is proved elsewhere.
        (change.entity === (0, invoice_words_fixture_js_1.entity)('invoice') ||
            (change.kind === 'addRecordType' &&
                change.label === 'Invoice')))).replaceAll(`"target":"${(0, invoice_words_fixture_js_1.entity)('client')}"`, `"target":"${party}","recipientScope":"tenantShared"`));
    await f.live({
        kind: 'changeSet',
        patches: [...types, ...SITE, paper()],
    });
    const link = (0, customer_link_js_1.draftCustomerLink)((await f.customize.service.targets()).customerLinkTargets ?? [], {
        kind: 'declareCustomerLink',
        revisionId: paper().revisionId,
        label: 'Invoice link',
        contactRelationId: (0, invoice_words_fixture_js_1.relation)('invoice_client'),
        maximumLifetimeHours: 2,
    });
    strict_1.default.ok(link.purpose.kind !== 'submitFiles' &&
        link.purpose.disclosedFieldIds.includes(NAME), 'the link names the customer’s name');
    await f.live(link);
    const grant = (one) => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
           ON CONFLICT DO NOTHING`, [
        f.staff.tenantId,
        f.staff.environmentId,
        f.principalId,
        (0, document_template_schema_js_1.customerDisclosePermission)(one),
        one,
    ]);
    for (const one of [
        (0, invoice_words_fixture_js_1.field)('invoice_name'),
        (0, invoice_words_fixture_js_1.field)('invoice_currency'),
        (0, invoice_words_fixture_js_1.field)('invoice_lines_item'),
        (0, invoice_words_fixture_js_1.id)('field', 'item_name'),
        (0, invoice_words_fixture_js_1.field)('site_name'),
        (0, invoice_words_fixture_js_1.field)('site_opened'),
        (0, invoice_words_fixture_js_1.field)('site_place'),
    ])
        await grant(one);
    const { world } = f;
    const named = async () => String((await world.read('party', f.morgan)).values[NAME]);
    const rename = async (name) => {
        const { revision } = await world.read('party', f.morgan);
        const done = await world.invoke('party_update', {
            recordId: f.morgan,
            expectedRevision: revision,
            patch: { [NAME]: name },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const part = (0, node_crypto_1.randomUUID)();
    const ITEM = (0, invoice_words_fixture_js_1.id)('field', 'item_name');
    const created = await world.invoke('item_create', {
        recordId: part,
        values: {
            [ITEM]: 'Filter 10 inch',
            [(0, invoice_words_fixture_js_1.id)('field', 'item_sku')]: 'F-10',
            [(0, invoice_words_fixture_js_1.id)('field', 'item_base_unit')]: 'EA',
        },
        relations: {},
    });
    strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
    const invoice = async (name, site) => {
        const { recordId } = await world.create('custom_invoice', {
            name,
            currency: 'CAD',
            document_date: new Date().toISOString().slice(0, 10),
        }, { client: f.morgan, ...(site && { site }) });
        const line = await world.create('custom_invoice_lines', { line_number: '1', item: 'Service visit', amount: '40' }, { parent: recordId, part });
        return { recordId, line };
    };
    const text = async (versionId) => (0, document_pdf_text_js_1.documentPdfText)((await f.pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                 USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`, [versionId])).rows[0].bytes);
    const publish = (recordId) => f.publish(recordId, 'custom_invoice', invoice_words_fixture_js_1.TEMPLATE);
    const before = await named();
    const site = async (name, hour) => world.create('custom_site', {
        name,
        opened: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `2026-05-13T${hour}:00`,
            zone: 'America/Edmonton',
        },
        place: {
            schemaVersion: 'northstar.address-value/v1',
            text: `${name}, gate ${hour}`,
        },
    }, { keeper: f.morgan });
    const [hill, mill] = [
        await site('Hill Road 12', '10'),
        await site('Mill Lane 3', '11'),
    ];
    const issued = await invoice('Invoice 1', hill.recordId);
    const draft = await invoice('Invoice 2');
    const { revision } = await world.read('custom_invoice', issued.recordId);
    const done = await world.invoke('custom_invoice_action_issue', {
        recordId: issued.recordId,
        expectedRevision: revision,
        arguments: {
            total: '40',
            lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                { recordId: issued.line.recordId, revision: issued.line.revision },
            ]),
        },
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    let versionId = '';
    await t.test('the invoice after two renames, and a draft', async () => {
        await rename('Maple Farm East');
        await rename('Maple Farm West');
        // The bill's own link is set anew, and the first site changes too. No
        // change of Customize makes "Set link" yet (LINK-SET-LATER), so what
        // that operation writes is written here: the link and its document.
        const setLink = async (local, recordId, name, from, to) => {
            const link = (0, invoice_words_fixture_js_1.relation)(`${local}_${name}`);
            const state = (value) => value === null
                ? { state: 'CLEARED' }
                : { state: 'VALUE', representation: 'VALUE', value };
            const client = await f.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                const moved = await client.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, invoice_words_fixture_js_1.entity)(local))}
                  SET ${(0, storage_js_1.physicalNameFor)('column', `${link}/target-record-id`)}=$2 WHERE record_id=$1`, [recordId, to]);
                strict_1.default.equal(moved.rowCount, 1);
                const written = await client.query(`INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
                 SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents,
                   to_jsonb(d) - 'stored_order' || jsonb_build_object('change_document_id',gen_random_uuid(),
                     'invocation_id',gen_random_uuid(),'changes',$2::jsonb))).*
                   FROM platform.trust_business_change_documents d WHERE d.record_id=$1 ORDER BY d.stored_order DESC LIMIT 1`, [
                    recordId,
                    JSON.stringify([
                        {
                            fieldId: (0, module_runtime_interpreter_js_1.auditFieldId)(link),
                            oldState: state(from),
                            newState: state(to),
                        },
                    ]),
                ]);
                strict_1.default.equal(written.rowCount, 1);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        await setLink('invoice', issued.recordId, 'site', hill.recordId, mill.recordId);
        await setLink('site', hill.recordId, 'keeper', f.morgan, null);
        const moved = await world.invoke('custom_site_update', {
            recordId: hill.recordId,
            expectedRevision: (await world.read('custom_site', hill.recordId))
                .revision,
            patch: {
                [(0, invoice_words_fixture_js_1.field)('site_name')]: 'Hill Road 14',
                [(0, invoice_words_fixture_js_1.field)('site_opened')]: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: '2026-08-01T15:00',
                    zone: 'America/Edmonton',
                },
                [(0, invoice_words_fixture_js_1.field)('site_place')]: {
                    schemaVersion: 'northstar.address-value/v1',
                    text: 'Somewhere else',
                },
            },
        });
        strict_1.default.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
        const renamed = await world.invoke('item_update', {
            recordId: part,
            expectedRevision: (await world.read('item', part)).revision,
            patch: { [ITEM]: 'Filter, new kind' },
        });
        strict_1.default.equal(renamed.outcome, 'succeeded', JSON.stringify(renamed));
        ({ versionId } = await publish(issued.recordId));
        const said = await text(versionId);
        for (const words of [
            'Site · Name: Hill Road 12',
            'Site · Opened: ',
            'Site · Place: Hill Road 12, gate 10',
            `Site · Keeper · Name: ${before}`,
            'Part · Name',
            'Filter 10 inch',
        ])
            strict_1.default.ok(said.includes(words), `${words} in:\n${said}`);
        strict_1.default.ok(!said.includes('new kind'), said);
        strict_1.default.match(said, /Site · Opened: [^\n]*10:00/u);
        strict_1.default.ok(said.includes(`Client · Name: ${before}`), said);
        strict_1.default.ok(!said.includes('Maple Farm'), said);
        const open = await publish(draft.recordId);
        strict_1.default.ok((await text(open.versionId)).includes('Client · Name: Maple Farm West'));
        strict_1.default.ok((await text(open.versionId)).includes('new kind'));
    });
    await t.test('the customer reads the same through their link', async () => {
        await f.enroll(issued.recordId, 'enroll-start', customer_link_fixture_js_1.company, link.definitionId);
        const send = () => f.staffAction('issue', issued.recordId, versionId, null, customer_link_fixture_js_1.company, link.definitionId);
        // Showing the name to a customer is a right of its own.
        const may = (revoked) => f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked} WHERE permission_id=$1`, [(0, document_template_schema_js_1.customerDisclosePermission)(NAME)]);
        strict_1.default.ok((await may('clock_timestamp()')).rowCount);
        await strict_1.default.rejects(send());
        await may('NULL');
        const invitation = await send();
        const token = new URLSearchParams(new URL(invitation.contactInvitation).hash.slice(1)).get('invite');
        const handle = await f.redeem({
            url: invitation.contactInvitation,
            claims: f.identity.invitations.read(token, f.realm.origin),
        }, await f.account(f.morgan));
        strict_1.default.ok(handle, 'the customer could not open their link');
        await rename('Maple Farm North');
        const { rows } = await f.read(handle);
        strict_1.default.equal(rows[0].version, versionId);
        const said = (0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes);
        strict_1.default.ok(said.includes(`Client · Name: ${before}`), said);
        strict_1.default.ok(!said.includes('Maple Farm'), said);
    });
}));
