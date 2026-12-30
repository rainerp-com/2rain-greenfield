"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const canonical_model_1 = require("@north-star/canonical-model");
const document_templates_js_1 = require("../../packages/compiler/src/document-templates.js");
const civil_date_js_1 = require("../../packages/runtime/src/civil-date.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const document_pdf_js_1 = require("../../packages/postgres-provider/src/document-pdf.js");
const document_content_js_1 = require("../../packages/postgres-provider/src/document-content.js");
(0, node_test_1.default)('PDFKit emits deterministic admissible PDF bytes inside the document isolate', async () => {
    const input = {
        name: 'North Star',
        identity: 'PO-014',
        paper: 'LETTER',
        ink: '#131a24',
        accent: '#1d4165',
        logoDataUri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoBwAAgQCA05RTSgAAAABJRU5ErkJggg==',
        pageNumbers: true,
        blocks: [
            { kind: 'heading', text: 'Purchase order' },
            { kind: 'text', text: 'Ready to send' },
            {
                kind: 'table',
                title: 'Lines',
                columns: ['Item', 'Quantity'],
                rows: [['Large box', '4']],
            },
        ],
    };
    const signal = new AbortController().signal;
    const first = await (0, document_pdf_js_1.renderDocumentPdf)(input, signal);
    strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(first), /Large box/u, 'saved PDF lost its line cell');
    strict_1.default.deepEqual(await (0, document_pdf_js_1.renderDocumentPdf)(input, signal), first);
    strict_1.default.notDeepEqual(await (0, document_pdf_js_1.renderDocumentPdf)({ ...input, identity: 'PO-015' }, signal), first);
    strict_1.default.equal(await (0, document_content_js_1.validateDocumentContent)(first, 'application/pdf'), 'application/pdf');
});
(0, node_test_1.default)('the PDF guest cannot use fetch, WebSocket, require or process to reach a network', async () => {
    strict_1.default.deepEqual(await (0, document_pdf_js_1.probeDocumentPdfNetwork)(new AbortController().signal), [true, true, true, true]);
});
(0, node_test_1.default)('the renderer refuses the twenty-first PDF page', async () => {
    const input = {
        name: 'Page bound',
        identity: null,
        paper: 'LETTER',
        ink: '#131a24',
        accent: '#1d4165',
        logoDataUri: null,
        pageNumbers: true,
        blocks: Array.from({ length: 21 }, () => ({
            kind: 'text',
            text: Array.from({ length: 37 }, () => 'Bounded output').join('\n'),
        })),
    };
    const signal = new AbortController().signal;
    const twenty = await (0, document_pdf_js_1.renderDocumentPdf)({ ...input, blocks: input.blocks.slice(0, 20) }, signal);
    strict_1.default.equal(/\/Count (\d+)\b/u.exec(twenty.toString('latin1'))?.[1], '20');
    await strict_1.default.rejects((0, document_pdf_js_1.renderDocumentPdf)(input, signal), { status: 422 });
});
(0, node_test_1.default)('template money uses its declared currency and rejects a text override', () => {
    const parsed = (0, canonical_model_1.parseVersionedAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    strict_1.default.ok(parsed.languageVersion === 'v6');
    const definition = (0, canonical_model_1.normalizeApplicationPackage)(parsed);
    const ns = 'northstar.app:';
    const amountId = ns + 'field.purchase_order_freight_amount';
    const fields = definition.fields.map((field) => field.fieldId === amountId
        ? {
            ...field,
            fieldType: {
                kind: 'moneyFieldType',
                currencyCode: 'USD',
                minorUnit: 2,
                precision: 18,
                scale: 2,
                representation: 'canonicalString',
                schemaVersion: 'v6',
            },
        }
        : field);
    const revision = {
        schemaVersion: 'v6',
        entityId: ns + 'entity.purchase_order',
        templateId: ns + 'template.test_money',
        revisionId: ns + 'revision.test_money',
        documentKind: 'purchaseOrder',
        label: 'Purchase order',
        headerQueryId: ns + 'query.purchase_order_get',
        identityFieldId: ns + 'field.purchase_order_number',
        currencyFieldId: null,
        format: {
            locale: 'en-CA',
            timeZone: 'UTC',
            currency: 'USD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [{ kind: 'field', fieldId: amountId, label: 'Freight' }],
        pageNumbers: false,
    };
    const compile = (template) => (0, document_templates_js_1.compileDocumentTemplates)({
        ...definition,
        fields,
        documentTemplateRevisions: [template],
        documentTemplatePointers: [
            {
                schemaVersion: 'v6',
                templateId: template.templateId,
                activeRevisionId: template.revisionId,
            },
        ],
    });
    strict_1.default.ok(compile(revision).templates);
    strict_1.default.match(compile({ ...revision, currencyFieldId: ns + 'field.purchase_order_notes' })
        .message ?? '', /currency declared by the field type/u);
    strict_1.default.match(compile({ ...revision, format: { ...revision.format, currency: 'CAD' } })
        .message ?? '', /currency declared by the field type/u);
});
(0, node_test_1.default)('civil dates accept date fields serialized at ISO midnight', () => {
    const expected = '2026-11-18T00:00:00.000Z';
    strict_1.default.equal((0, civil_date_js_1.readCivilDate)('dateFieldType', '2026-11-18')?.toISOString(), expected);
    strict_1.default.equal((0, civil_date_js_1.readCivilDate)('dateFieldType', expected)?.toISOString(), expected);
    strict_1.default.equal((0, civil_date_js_1.readCivilDate)('dateTimeFieldType', expected)?.toISOString(), expected);
    strict_1.default.equal((0, civil_date_js_1.readCivilDate)('dateFieldType', '2026-02-30'), null);
    strict_1.default.equal((0, civil_date_js_1.readCivilDate)('dateTimeFieldType', '2026-11-18T12:00:00.000Z'), null);
});
(0, node_test_1.default)('a platform PDF passes the upload scan whatever its record IDs and company name', async () => {
    const signal = new AbortController().signal;
    for (let round = 0; round < 3; round++) {
        const input = {
            name: 'North O/A',
            identity: 'Edition ' + String(round),
            paper: 'LETTER',
            ink: '#131a24',
            accent: '#1d4165',
            logoDataUri: null,
            pageNumbers: true,
            blocks: [
                { kind: 'heading', text: 'North O/A' },
                {
                    kind: 'table',
                    title: 'Lines',
                    columns: ['Item', 'Id'],
                    rows: Array.from({ length: 100 }, (_, row) => [
                        'CAP-' + String(row),
                        (0, node_crypto_1.randomUUID)(),
                    ]),
                },
            ],
        };
        const bytes = await (0, document_pdf_js_1.renderDocumentPdf)(input, signal);
        strict_1.default.ok(!bytes.toString('latin1').includes('/FlateDecode'), 'a compressed stream can carry a banned name by chance');
        strict_1.default.equal(await (0, document_content_js_1.validateDocumentContent)(bytes, 'application/pdf'), 'application/pdf');
    }
});
