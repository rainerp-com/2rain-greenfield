"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCAN-1 slice 3: a paper prints the code of its record, and a label is a paper
 * on a small sheet. "Plain" is a type made up for the test. The form and the
 * assistant write the same design; what cannot be is refused in words; and what
 * is drawn on the PDF is, square by square, the code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const code_drawing_js_1 = require("../../packages/canonical-model/src/code-drawing.js");
const label_paper_js_1 = require("../../packages/canonical-model/src/label-paper.js");
const document_templates_js_1 = require("../../packages/compiler/src/document-templates.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const record_codes_js_1 = require("../../packages/runtime/src/record-codes.js");
const document_pdf_js_1 = require("../../packages/postgres-provider/src/document-pdf.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const paper_code_js_1 = require("../../packages/postgres-provider/src/paper-code.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const codes = {
    kind: 'declareRecordCodes',
    entity: change_history_fixture_js_1.PLAIN,
    codes: 'addAndMake',
};
const design = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), codes]);
const targetsOf = (source) => (0, linked_paper_design_js_1.paperTargets)(source);
const targetOf = (source) => targetsOf(source).find(({ entityId }) => entityId === change_history_fixture_js_1.PLAIN);
const query = targetOf(design).queries[0];
const own = query.fields.find(({ kind }) => kind === 'textFieldType');
const label = (more = {}) => (0, document_template_draft_js_1.draftDocumentTemplate)(targetsOf(design), {
    kind: 'addDocumentTemplateRevision',
    entity: change_history_fixture_js_1.PLAIN,
    templateEdit: {
        label: 'Sticker',
        documentKind: 'label',
        codes: ['qr', 'bars'],
        fields: [own.fieldId],
        ...more,
    },
});
const refusal = (...chain) => {
    const outcome = (0, change_history_fixture_js_1.applyChain)([...(0, change_history_fixture_js_1.orderTypes)(), ...chain]);
    if (outcome.status !== 'applied')
        return 'message' in outcome ? outcome.message : '';
    return ((0, document_templates_js_1.compileDocumentTemplates)((0, three_in_one_setup_js_1.normalized)(outcome.authored))
        .message ?? '');
};
(0, node_test_1.default)('the form and the assistant write the same label', () => {
    const drafted = label();
    strict_1.default.equal(drafted.identityFieldId, null);
    strict_1.default.equal(drafted.format.pageSize, label_paper_js_1.LABEL_SIZE_IDS[0]);
    strict_1.default.equal(drafted.pageNumbers, false);
    strict_1.default.deepEqual(drafted.layout.map((block) => [
        block.kind,
        'draw' in block ? block.draw : null,
    ]), [
        ['heading', null],
        ['code', 'qr'],
        ['code', 'bars'],
        ['field', null],
    ]);
    const typed = (0, document_template_draft_js_1.templatePatchFromForm)({
        label: 'Sticker',
        documentKind: 'label',
        previousRevisionId: '',
        identity: `${query.queryId}/`,
        heading: 'Sticker',
        body: '',
        code_qr: 'on',
        code_bars: 'on',
        field_0: `${query.queryId}/${own.fieldId}`,
        locale: 'en-CA',
        timeZone: 'UTC',
        currency: 'CAD',
        dateStyle: 'medium',
        pageSize: label_paper_js_1.LABEL_SIZE_IDS[0],
        numberGrouping: 'on',
    }, targetOf(design));
    strict_1.default.deepEqual({ ...typed, revisionId: null }, { ...drafted, revisionId: null });
});
(0, node_test_1.default)('it compiles, asks for its own reader, and a design without one does not', () => {
    const floor = (...more) => (0, composed_application_runtime_js_1.parseCompiledApplication)((0, change_history_fixture_js_1.historyRelease)([...(0, change_history_fixture_js_1.orderTypes)(), codes, ...more])).application.compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.equal(refusal(codes, label()), '');
    strict_1.default.ok(floor(label()) >= label_paper_js_1.PAPER_CODE_SURFACE_READER);
    strict_1.default.ok(floor() < label_paper_js_1.PAPER_CODE_SURFACE_READER);
});
(0, node_test_1.default)('what cannot be is refused in words', () => {
    // A paper of a type without codes; and codes taken off while a paper has them.
    strict_1.default.match(refusal(label()), /its record type needs codes to scan/u);
    strict_1.default.match(refusal(codes, label(), { ...codes, codes: 'none' }), /needs codes to scan.*take the code off this paper first/u);
    const revision = label();
    const said = (more) => (0, label_paper_js_1.paperCodeRefusal)(design, { ...revision, ...more });
    strict_1.default.equal(said({}), null);
    strict_1.default.match(said({ format: { ...revision.format, pageSize: 'A4' } }), /one of the label sizes/u);
    strict_1.default.match(said({ documentKind: 'workOrder' }), /Only a label/u);
    strict_1.default.match(said({ layout: [...revision.layout, { kind: 'code', draw: 'qr' }] }), /at most/u);
    // Where codes are off, neither the form nor the assistant offers them.
    const without = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    strict_1.default.equal(targetOf(without).codes, undefined);
    strict_1.default.throws(() => (0, document_template_draft_js_1.draftDocumentTemplate)(targetsOf(without), {
        kind: 'addDocumentTemplateRevision',
        entity: change_history_fixture_js_1.PLAIN,
        templateEdit: { label: 'X', documentKind: 'label', codes: ['qr'] },
    }), /have no codes to scan/u);
});
(0, node_test_1.default)('the code on a paper: the newest made here, else the newest it came with, never one of a batch', () => {
    const one = (code, addedAt, more = {}) => ({
        codeId: code,
        code,
        made: false,
        trackingNumber: null,
        addedAt,
        removedAt: null,
        ...more,
    });
    const came = one('CAME', '2026-03-01');
    const old = one('OLD', '2026-01-01', { made: true });
    strict_1.default.equal((0, record_codes_js_1.codeToPrint)([came, old]), 'OLD');
    strict_1.default.equal((0, record_codes_js_1.codeToPrint)([came, old, one('NEW', '2026-02-01', { made: true })]), 'NEW');
    strict_1.default.equal((0, record_codes_js_1.codeToPrint)([came, one('B', '2026-04-01')]), 'B');
    strict_1.default.equal((0, record_codes_js_1.codeToPrint)([
        one('BATCH', '2026-05-01', { trackingNumber: 'L-1' }),
        one('OFF', '2026-05-01', { removedAt: '2026-06-01' }),
    ]), null);
});
(0, node_test_1.default)('on the PDF stand the very squares and bars of the code, and only what fits', async () => {
    const signal = new AbortController().signal;
    const code = 'K7M2P9QX4T';
    const print = (paper, ...blocks) => (0, document_pdf_js_1.renderDocumentPdf)({
        name: 'Nobody sees this',
        identity: null,
        paper,
        ink: '#112233',
        accent: '#112233',
        logoDataUri: null,
        pageNumbers: false,
        blocks: [],
        labels: [blocks],
    }, signal);
    const words = [
        { kind: 'heading', text: 'Red kettle' },
        { kind: 'text', text: 'Shelf: B-12' },
    ];
    const pdf = await print('LABEL_57X32', ...words, (0, paper_code_js_1.drawnCode)('qr', code), (0, paper_code_js_1.drawnCode)('bars', code));
    const text = (0, document_pdf_text_js_1.documentPdfText)(pdf);
    for (const said of ['Red kettle', 'Shelf: B-12', code])
        strict_1.default.ok(text.includes(said), text);
    strict_1.default.ok(!text.includes('Nobody'), text);
    // 57 by 32 mm, in points.
    strict_1.default.match(pdf.toString('latin1'), /MediaBox \[0 0 161\.57\d* 90\.70\d*\]/u);
    const pieces = [
        ...pdf
            .toString('latin1')
            .matchAll(/^([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re$/gmu),
    ].map((found) => found.slice(1).map(Number));
    const squares = (0, code_drawing_js_1.qrSquares)(code);
    const seen = squares.map((row) => row.map(() => false));
    for (const [x, y, wide] of pieces.filter(([, , , high]) => high === 1))
        for (let at = 0; at < wide; at++)
            seen[y - 4][x - 4 + at] = true;
    strict_1.default.deepEqual(seen, squares);
    strict_1.default.deepEqual(pieces.filter(([, , , high]) => high !== 1).map(([x, , wide]) => [x, wide]), (0, code_drawing_js_1.code128Bars)(code).bars.map(({ at, wide }) => [at + 10, wide]));
    // Too much, or bars finer than a scanner reads: refused, never left out.
    for (const more of [
        { kind: 'text', text: 'many words '.repeat(60) },
        (0, paper_code_js_1.drawnCode)('bars', 'X'.repeat(60)),
    ])
        await strict_1.default.rejects(print('LABEL_50X25', ...words, more, (0, paper_code_js_1.drawnCode)('qr', code)), /does not fit on its size/u);
    strict_1.default.throws(() => (0, paper_code_js_1.drawnCode)('bars', 'Krähe'), /Print it as a QR code/u);
});
