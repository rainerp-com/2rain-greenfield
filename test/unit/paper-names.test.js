"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAPER-NAMES-1: a printed field, or a column, of a linked record: what the
 * form and the drafter offer, that both write the same paper, that the form
 * opens it again, and what the form, an import and the compiler refuse alike.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const linked_names_js_1 = require("../../packages/canonical-model/src/linked-names.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const document_pdf_js_1 = require("../../packages/postgres-provider/src/document-pdf.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const paper_names_design_js_1 = require("../helpers/paper-names-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const parsed = (patch) => {
    const result = (0, index_js_2.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const apply = (authored, ...patches) => {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, patches.map(parsed), undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const TYPES = [
    { kind: 'changeSet', patches: paper_names_design_js_1.SLIP_TYPES },
    { kind: 'changeSet', patches: paper_names_design_js_1.JOB_TYPES },
];
const authored = apply(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), ...TYPES);
const target = (of = authored, local = 'slip') => (0, paper_names_design_js_1.paperTargets)(of).find(({ entityId }) => entityId === (0, paper_names_design_js_1.entity)(local));
const release = (...papers) => (0, combined_business_js_1.installableRelease)([...TYPES.map(parsed), ...papers.map(parsed)]);
const FORMAT = {
    locale: 'en-CA',
    timeZone: 'UTC',
    currency: 'CAD',
    dateStyle: 'medium',
    pageSize: 'LETTER',
    numberGrouping: 'on',
    pageNumbers: 'on',
};
(0, node_test_1.default)('the fields of linked records are offered in the words of the lists, one and two links away', () => {
    const slip = target();
    const [header] = slip.queries;
    const labels = header.names.map(({ label }) => label);
    for (const label of [
        'Client · Name',
        'Client · Address',
        'Request · Name',
        'Request · Client · Name',
    ])
        strict_1.default.ok(labels.includes(label), `${label} in ${labels.join(', ')}`);
    const lines = slip.tables.find(({ relationId }) => relationId === (0, paper_names_design_js_1.relation)('slip_lines_parent'));
    strict_1.default.ok(lines.names.some(({ label }) => label === 'Part · SKU'));
    strict_1.default.ok(lines.names.some(({ label }) => label === 'Asked line · Part · SKU'));
    // No amount of a linked record is offered: a pay, a credit, a cost, a price.
    const all = [...header.names, ...lines.names];
    strict_1.default.deepEqual(all.filter(({ label, kind }) => /hourly pay|· credit$|cost|price/iu.test(label) ||
        /Decimal|money|quantity/u.test(kind)), []);
});
(0, node_test_1.default)('no choice of any type prints another record’s number, and an import of one is refused', () => {
    const numbers = (0, linked_names_js_1.recordNumberFieldIds)((0, catalog_definition_js_1.catalogDefinition)(authored));
    const stored = [
        'shipment_line_item_id',
        'sales_order_line_item_id',
        'sales_order_customer_party_id',
        'customer_invoice_customer_party_id',
        'party_default_salesperson_party_id',
        'item_preferred_supplier_id',
    ];
    for (const one of stored)
        strict_1.default.ok(numbers.has(`northstar.app:field.${one}`), one);
    for (const type of (0, paper_names_design_js_1.paperTargets)(authored))
        for (const source of [
            ...type.queries,
            ...type.tables,
            ...(type.linked ?? []),
            ...(type.linked ?? []).flatMap(({ lines }) => lines),
        ])
            for (const { label, fieldId } of [
                ...source.fields,
                ...(source.names ?? []),
            ])
                strict_1.default.ok(!numbers.has(fieldId.split('>').at(-1)), `${type.label}: ${label}`);
    const copy = structuredClone((0, paper_names_design_js_1.paper)(authored, 'slip'));
    const table = copy.layout.find((block) => block.kind === 'table');
    table.columns.at(-1).fieldId =
        'northstar.app:field.item_preferred_location_id';
    strict_1.default.throws(() => release(copy), /it holds the number of another record, not its name/u);
});
(0, node_test_1.default)('the form and the drafter write the same paper, and the form opens it again', () => {
    const drafted = (0, paper_names_design_js_1.paper)(authored, 'slip');
    const header = (0, paper_names_design_js_1.query)('slip_get');
    const line = `${(0, paper_names_design_js_1.query)('slip_lines_list')}/${(0, paper_names_design_js_1.relation)('slip_lines_parent')}`;
    const formed = (0, document_template_draft_js_1.templatePatchFromForm)({
        label: 'Packing slip',
        documentKind: 'workOrder',
        identity: `${header}/${(0, paper_names_design_js_1.field)('slip_name')}`,
        heading: 'Packing slip',
        ...Object.fromEntries(paper_names_design_js_1.SLIP_EDIT.fields.map((one, index) => [
            `field_${String(index)}`,
            `${header}/${one}`,
        ])),
        tableLabel: 'In the box',
        ...Object.fromEntries(paper_names_design_js_1.SLIP_EDIT.table.columns.map((one, index) => [
            `column_${String(index)}`,
            `${line}/${one}`,
        ])),
        ...FORMAT,
    }, target());
    strict_1.default.deepEqual(formed.layout, drafted.layout);
    strict_1.default.deepEqual(drafted.layout[2], {
        kind: 'field',
        fieldId: (0, paper_names_design_js_1.field)('client_name'),
        label: 'Client · Name',
        via: [
            { relationId: (0, paper_names_design_js_1.relation)('slip_client'), queryId: (0, paper_names_design_js_1.query)('client_list') },
        ],
    });
    const saved = target(apply(authored, drafted));
    strict_1.default.ok((0, document_template_draft_js_1.canReviseTemplateInForm)(saved.templates[0], saved));
    const again = (0, paper_names_design_js_1.paper)(apply(authored, drafted), 'slip', {
        template: drafted.templateId,
        heading: 'Delivery',
    });
    strict_1.default.deepEqual(again.layout.slice(1), drafted.layout.slice(1));
});
(0, node_test_1.default)('the release asks for a reader that knows such a field, and only then', () => {
    const minimum = (compiled) => (0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application.compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.ok(minimum(release((0, paper_names_design_js_1.paper)(authored, 'slip'))) >= linked_names_js_1.LINKED_NAME_SURFACE_READER);
    const plain = (0, paper_names_design_js_1.paper)(authored, 'slip', {
        ...paper_names_design_js_1.SLIP_EDIT,
        fields: [(0, paper_names_design_js_1.field)('slip_name')],
        table: null,
    });
    strict_1.default.ok(minimum(release(plain)) < linked_names_js_1.LINKED_NAME_SURFACE_READER);
});
(0, node_test_1.default)('an import is refused what the form does not offer', () => {
    const drafted = (0, paper_names_design_js_1.paper)(authored, 'slip');
    const refused = (change, words) => {
        const copy = structuredClone(drafted);
        change(copy);
        strict_1.default.throws(() => release(copy), words);
    };
    const first = (one) => one.layout.find((block) => block.kind === 'field' && block.via?.length === 1);
    for (const amount of ['client_hourly_pay', 'client_credit'])
        refused((one) => {
            first(one).fieldId = (0, paper_names_design_js_1.field)(amount);
        }, /“Client · Name”: an amount of a linked record is not printed/u);
    // Another record's link, a list of other records, a field of the first one.
    refused((one) => {
        first(one).via[0].relationId = (0, paper_names_design_js_1.relation)('request_client');
    }, /choose a link of this record/u);
    refused((one) => {
        first(one).via[0].queryId = (0, paper_names_design_js_1.query)('site_list');
    }, /choose a link of this record/u);
    refused((one) => {
        first(one).fieldId = (0, paper_names_design_js_1.field)('slip_name');
    }, /choose a field that the list of the linked records shows/u);
    // A cost of the item, two links away.
    refused((one) => {
        const table = one.layout.find((block) => block.kind === 'table');
        table.columns.at(-1).fieldId =
            'northstar.app:field.item_standard_cost_cad';
    }, /an amount of a linked record is not printed/u);
    refused((one) => {
        const table = one.layout.find((block) => block.kind === 'table');
        table.columns = table.columns.filter((column) => column.via);
    }, /show at least one column of its own/u);
    refused((one) => {
        const table = one.layout.find((block) => block.kind === 'table');
        table.columns.push(structuredClone(table.columns.at(-1)));
    }, /show each column of a table once/u);
    // "Stock by item" tells a role of one company the whole item.
    refused((one) => {
        const table = one.layout.find((block) => block.kind === 'table');
        table.columns[1].via[0].queryId = 'northstar.app:query.item_stock_list';
    }, /choose a link of this record/u);
    // Three links are no shape of the language.
    const three = structuredClone(drafted);
    first(three).via.push(first(three).via[0], first(three).via[0]);
    strict_1.default.notEqual((0, index_js_2.parseCustomizationPatch)(three).status, 'parsed');
    // The drafter says the same to a place that is not listed.
    strict_1.default.throws(() => (0, paper_names_design_js_1.paper)(authored, 'slip', {
        ...paper_names_design_js_1.SLIP_EDIT,
        fields: [(0, paper_names_design_js_1.via)((0, paper_names_design_js_1.relation)('slip_client'), (0, paper_names_design_js_1.field)('client_credit'))],
    }), /Choose a field from the selected source/u);
});
(0, node_test_1.default)('what a role does not see, a field or the records of others, is on no paper: the two are refused together', () => {
    const hides = (restriction) => [
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: 'rep',
                label: 'Rep',
                applicationPermissions: ['northstar.app:permission.custom_client_read'],
            },
        },
        {
            kind: 'declareRoleReads',
            roleKey: 'rep',
            entity: (0, paper_names_design_js_1.entity)('client'),
            hiddenFields: [],
            ...restriction,
        },
    ];
    const address = hides({ hiddenFields: [(0, paper_names_design_js_1.field)('client_address')] });
    const others = hides({ ownBy: (0, paper_names_design_js_1.relation)('client_rep') });
    strict_1.default.throws(() => release((0, paper_names_design_js_1.paper)(authored, 'slip'), ...address), /a printed paper \(“Packing slip”\) would still show it/u);
    strict_1.default.throws(() => release(...address, (0, paper_names_design_js_1.paper)(authored, 'slip')), /Address/u);
    for (const both of [
        [(0, paper_names_design_js_1.paper)(authored, 'slip'), ...others],
        [...others, (0, paper_names_design_js_1.paper)(authored, 'slip')],
    ])
        strict_1.default.throws(() => release(...both), /own records of Client/u);
});
(0, node_test_1.default)('no record all companies share leads on to a record of one of them', () => {
    // So a paper of one company never meets a client of another on its way.
    strict_1.default.throws(() => release({
        kind: 'addRecordType',
        label: 'Depot',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }, {
        kind: 'addLink',
        entity: (0, paper_names_design_js_1.entity)('depot'),
        label: 'Run by',
        target: (0, paper_names_design_js_1.entity)('client'),
        required: false,
    }), /tenant-shared sources can only link to tenant-shared targets/u);
});
(0, node_test_1.default)('the approver reads whose field it is, and what a paper keeps', () => {
    const drafted = (0, paper_names_design_js_1.paper)(authored, 'slip');
    const words = (0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, three_in_one_setup_js_1.normalized)(authored),
        to: (0, three_in_one_setup_js_1.normalized)(apply(authored, drafted)),
    });
    const told = JSON.stringify(words);
    for (const one of [
        `“Client · Name” (${(0, paper_names_design_js_1.field)('client_name')} of Client, linked by ${(0, paper_names_design_js_1.relation)('slip_client')}`,
        'then Client, linked by',
        'Reads fields of linked records with the rights of the person who makes the paper',
        'never reads those records again',
        'as they were when it was issued',
    ])
        strict_1.default.ok(told.includes(one), `${one} in:\n${told}`);
});
(0, node_test_1.default)('the assistant is told each link once', () => {
    const lines = (0, ai_draft_js_1.documentTemplatePromptLines)({
        documentTemplateTargets: (0, paper_names_design_js_1.paperTargets)(authored),
    });
    const told = lines.join('\n');
    strict_1.default.ok(told.includes(`${(0, paper_names_design_js_1.relation)('slip_client')} → ${(0, paper_names_design_js_1.query)('client_list')}`));
    strict_1.default.equal(told.split(`${(0, paper_names_design_js_1.relation)('slip_client')} → `).length, 2);
    strict_1.default.ok(told.includes('write link>field, or link>link>field'));
});
(0, node_test_1.default)('a long name stands on more lines of its own column', async () => {
    const long = 'Filter housing with double seal for the northern plant '
        .repeat(6)
        .trim();
    const pdf = await (0, document_pdf_js_1.renderDocumentPdf)({
        name: 'Company',
        identity: null,
        paper: 'LETTER',
        ink: '#000000',
        accent: '#000000',
        logoDataUri: null,
        pageNumbers: true,
        blocks: [
            {
                kind: 'table',
                title: 'In the box',
                columns: ['Quantity', 'Part · Name', 'Part · SKU'],
                rows: [
                    ['3', long, 'F-10'],
                    ['1', 'Belt', 'B-2'],
                ],
            },
        ],
    }, new AbortController().signal);
    const text = (0, document_pdf_text_js_1.documentPdfText)(pdf).replace(/\s+/gu, ' ');
    strict_1.default.ok(text.includes(long), text);
    strict_1.default.ok(text.indexOf('Belt') > text.indexOf('northern plant'));
});
(0, node_test_1.default)('a field printed as its own and through a link is named both ways', () => {
    const via = [{ relationId: 'a:r.parent', queryId: 'a:q.list' }];
    const own = { kind: 'field', fieldId: 'a:f.name', label: 'Name' };
    const layout = [own, { ...own, label: 'Parent · Name', via }];
    strict_1.default.equal((0, linked_names_js_1.linkedLabelOf)({ layout }, 'a:f.name'), 'Name, Parent · Name');
    strict_1.default.equal((0, linked_names_js_1.linkedLabelOf)({ layout: [own] }, 'a:f.name'), undefined);
});
(0, node_test_1.default)('one place is called by its links and its field', () => {
    strict_1.default.equal((0, linked_names_js_1.placeToken)({
        fieldId: paper_names_design_js_1.PART_NUMBER,
        via: [{ relationId: 'a:r.b', queryId: 'a:q.b' }],
    }), `a:r.b>${paper_names_design_js_1.PART_NUMBER}`);
});
