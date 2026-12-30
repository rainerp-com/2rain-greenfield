"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAPERS-LINKED-1: the form and the drafter write one change, the compiler
 * admits only what the paper can show truthfully, the approver reads it in
 * words, and a paper without the new choice keeps its bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_template_schema_js_1 = require("../../packages/canonical-model/src/document-template-schema.js");
const linked_paper_js_1 = require("../../packages/canonical-model/src/linked-paper.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const document_linked_sources_js_1 = require("../../packages/postgres-provider/src/document-linked-sources.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const document_pdf_js_1 = require("../../packages/postgres-provider/src/document-pdf.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const made_totals_fixture_js_1 = require("../helpers/made-totals-fixture.js");
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const parsed = (patch) => {
    const result = (0, index_js_1.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const apply = (authored, patch) => {
    const result = (0, index_js_1.applyCustomizationPatches)(authored, [parsed(patch)], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const TYPE = { kind: 'changeSet', patches: linked_paper_design_js_1.JOB.type };
const authored = apply(base, TYPE);
const target = (0, linked_paper_design_js_1.paperTargets)(authored).find(({ entityId }) => entityId === linked_paper_design_js_1.JOB.entity);
const release = (layout) => {
    const paper = linked_paper_design_js_1.JOB.paper(authored);
    return (0, combined_business_js_1.installableRelease)([
        parsed(TYPE),
        parsed(layout ? { ...paper, layout } : paper),
    ]);
};
const refused = (change, words) => {
    const layout = structuredClone(linked_paper_design_js_1.JOB.paper(authored).layout);
    change(layout);
    strict_1.default.throws(() => release(layout), words);
};
const linkedOf = (layout) => layout.find((block) => block.kind === 'linkedTable');
(0, node_test_1.default)('the records that link here and the worked-out figures are offered', () => {
    const linked = target.linked.find(({ relationId }) => relationId === linked_paper_design_js_1.JOB.link);
    strict_1.default.equal(linked.label, 'Section (Job)');
    strict_1.default.ok(linked.lines.some(({ relationId }) => relationId === linked_paper_design_js_1.JOB.lines));
    strict_1.default.deepEqual(target.queries[0].worked.map(({ label }) => label).sort(), ['Agreed total', 'Sum of parts']);
});
(0, node_test_1.default)('the form and the drafter write the same paper, and the form opens it again', () => {
    const drafted = linked_paper_design_js_1.JOB.paper(authored);
    const header = drafted.headerQueryId;
    const own = `${linked_paper_design_js_1.JOB.partList}/${linked_paper_design_js_1.JOB.link}`;
    const line = `${own}/${linked_paper_design_js_1.JOB.lineList}/${linked_paper_design_js_1.JOB.lines}`;
    const formed = (0, document_template_draft_js_1.templatePatchFromForm)({
        label: 'Job paper',
        documentKind: 'quote',
        identity: `${header}/${linked_paper_design_js_1.JOB.field('name')}`,
        heading: 'Job paper',
        field_0: `${header}/${linked_paper_design_js_1.JOB.field('name')}`,
        linkedLabel: 'Section',
        linked_0: `${own}/${linked_paper_design_js_1.JOB.partField('name')}`,
        linked_1: `${own}/${linked_paper_design_js_1.JOB.partField('note')}`,
        linked_2: `${own}/${linked_paper_design_js_1.JOB.partField('price')}`,
        linkedOrder: `${own}/${linked_paper_design_js_1.JOB.partField('position')}`,
        linkedOrderDirection: 'ascending',
        linkedSum: `${own}/${linked_paper_design_js_1.JOB.partField('price')}`,
        linkedLine_0: `${line}/${linked_paper_design_js_1.JOB.lineField('what')}`,
        linkedLine_1: `${line}/${linked_paper_design_js_1.JOB.lineField('quantity')}`,
        under_0: `${header}/${linked_paper_design_js_1.JOB.field('discount')}`,
        under_1: `${header}/${linked_paper_design_js_1.JOB.agreed}`,
        locale: 'en-CA',
        timeZone: 'UTC',
        currency: 'CAD',
        dateStyle: 'medium',
        pageSize: 'LETTER',
        numberGrouping: 'on',
        pageNumbers: 'on',
    }, target);
    strict_1.default.deepEqual(formed.layout, drafted.layout);
    strict_1.default.deepEqual(drafted.layout.map(({ kind }) => kind), ['heading', 'field', 'linkedTable', 'field', 'worked']);
    // The lines come in the order of their number when nobody chose another.
    strict_1.default.deepEqual(linkedOf(drafted.layout), {
        kind: 'linkedTable',
        label: 'Section',
        queryId: linked_paper_design_js_1.JOB.partList,
        relationId: linked_paper_design_js_1.JOB.link,
        columns: [
            { fieldId: linked_paper_design_js_1.JOB.partField('name'), label: 'Name' },
            { fieldId: linked_paper_design_js_1.JOB.partField('note'), label: 'Note' },
            { fieldId: linked_paper_design_js_1.JOB.partField('price'), label: 'Price' },
        ],
        order: { fieldId: linked_paper_design_js_1.JOB.partField('position'), direction: 'ascending' },
        sum: { fieldId: linked_paper_design_js_1.JOB.partField('price'), label: 'Total' },
        lines: {
            queryId: linked_paper_design_js_1.JOB.lineList,
            relationId: linked_paper_design_js_1.JOB.lines,
            columns: [
                { fieldId: linked_paper_design_js_1.JOB.lineField('what'), label: 'What' },
                { fieldId: linked_paper_design_js_1.JOB.lineField('quantity'), label: 'Quantity' },
            ],
            order: {
                fieldId: linked_paper_design_js_1.JOB.lineField('line_number'),
                direction: 'ascending',
            },
        },
    });
    // Saved, it opens again and keeps everything but what is changed.
    const saved = (0, linked_paper_design_js_1.paperTargets)(apply(authored, drafted)).find(({ entityId }) => entityId === linked_paper_design_js_1.JOB.entity);
    const [revision] = saved.templates;
    strict_1.default.ok((0, document_template_draft_js_1.canReviseTemplateInForm)(revision, saved));
    const again = linked_paper_design_js_1.JOB.paper(apply(authored, drafted), {
        template: drafted.templateId,
        heading: 'Offer',
    });
    strict_1.default.deepEqual(again.layout.slice(1), drafted.layout.slice(1));
});
(0, node_test_1.default)('a link to the customer names every printed column and figure', () => {
    strict_1.default.deepEqual((0, document_template_schema_js_1.templateFieldIds)(linked_paper_design_js_1.JOB.paper(authored)), [
        linked_paper_design_js_1.JOB.field('name'),
        linked_paper_design_js_1.JOB.field('discount'),
        linked_paper_design_js_1.JOB.agreed,
        linked_paper_design_js_1.JOB.partField('name'),
        linked_paper_design_js_1.JOB.partField('note'),
        linked_paper_design_js_1.JOB.partField('price'),
        linked_paper_design_js_1.JOB.lineField('what'),
        linked_paper_design_js_1.JOB.lineField('quantity'),
    ].sort());
});
(0, node_test_1.default)('the release asks for a reader that knows the blocks, and only then', () => {
    const floor = (compiled) => (0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application.compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.ok(floor(release()) >= linked_paper_js_1.LINKED_PAPER_SURFACE_READER);
    const plain = linked_paper_design_js_1.JOB.paper(authored).layout.filter(({ kind }) => kind !== 'linkedTable' && kind !== 'worked');
    strict_1.default.ok(floor(release(plain)) < linked_paper_js_1.LINKED_PAPER_SURFACE_READER);
});
(0, node_test_1.default)('what a paper cannot show truthfully is refused in words', () => {
    refused((layout) => {
        linkedOf(layout).relationId = linked_paper_design_js_1.JOB.lines;
    }, /a list of records with a link to this record/u);
    refused((layout) => {
        linkedOf(layout).lines.relationId = linked_paper_design_js_1.JOB.link;
    }, /a list of records with a link to this record/u);
    refused((layout) => {
        linkedOf(layout).sum = { fieldId: linked_paper_design_js_1.JOB.partField('name'), label: 'Total' };
    }, /one of its own columns that holds numbers/u);
    refused((layout) => {
        const table = linkedOf(layout);
        table.columns = table.columns.slice(0, 2);
    }, /one of its own columns that holds numbers/u);
    refused((layout) => {
        const figure = layout.find((block) => block.kind === 'worked');
        figure.fieldId = linked_paper_design_js_1.JOB.partField('price');
    }, /a total or a worked-out field that the record already shows/u);
});
(0, node_test_1.default)('BATCH-273: a total of what a button made is refused in words, also inside a worked-out total', () => {
    const design = (0, many_makers_fixture_js_1.designed)((0, made_totals_fixture_js_1.madeTotalsDesign)());
    const v6 = (0, catalog_definition_js_1.catalogDefinition)(design);
    const get = v6.queries.find(({ queryType, sourceEntity }) => queryType === 'get' && sourceEntity.targetId === docgen_fixture_js_1.DOCGEN_BILL.order);
    const figures = (0, linked_paper_js_1.workedFiguresOf)(v6, get);
    strict_1.default.ok(typeof figures !== 'string', String(figures));
    const why = (fieldId) => (0, linked_paper_js_1.workedRefusal)(v6, get, figures, fieldId, null);
    strict_1.default.equal(why(made_totals_fixture_js_1.WHOLE_AMOUNT), null);
    // Left to bill is the whole amount less what was billed so far.
    for (const fieldId of [made_totals_fixture_js_1.BILLED, made_totals_fixture_js_1.LEFT, made_totals_fixture_js_1.RAISED])
        strict_1.default.match(String(why(fieldId)), /^what a button made or billed cannot be printed yet/u, `a paper may print ${fieldId}, and every press then ends in “unavailable”`);
    const offered = JSON.stringify((0, linked_paper_design_js_1.paperTargets)(design).find(({ entityId }) => entityId === docgen_fixture_js_1.DOCGEN_BILL.order));
    strict_1.default.ok(offered.includes(made_totals_fixture_js_1.WHOLE_AMOUNT));
    for (const fieldId of [made_totals_fixture_js_1.BILLED, made_totals_fixture_js_1.LEFT, made_totals_fixture_js_1.RAISED])
        strict_1.default.ok(!offered.includes(fieldId), `${fieldId} is offered for a paper`);
});
(0, node_test_1.default)('an amount in another currency than the paper is refused in words, wherever it stands', () => {
    const usd = (0, linked_paper_design_js_1.linkedPaperDesign)({
        local: 'custom_job',
        label: 'Job',
        part: 'custom_section',
        partLabel: 'Section',
        line: 'Parts',
        money: 'USD',
    });
    const types = { kind: 'changeSet', patches: usd.type };
    const design = apply(base, types);
    const paper = usd.paper(design);
    const made = (change, currency = 'CAD') => (0, combined_business_js_1.installableRelease)([
        parsed(types),
        parsed({
            ...paper,
            format: { ...paper.format, currency },
            layout: change(structuredClone(paper.layout)),
        }),
    ]);
    const only = (kind) => (layout) => layout.filter((block) => block.kind === 'heading' || block.kind === kind);
    const words = /it is in USD and the paper is in CAD/u;
    // The table with its sum, then without it: the column alone.
    strict_1.default.throws(() => made(only('linkedTable')), words);
    strict_1.default.throws(() => made((layout) => {
        const table = linkedOf(layout);
        delete table.sum;
        delete table.lines;
        return [layout[0], table];
    }), words);
    // The derived total, the total it adds up, and the job's own discount.
    strict_1.default.throws(() => made(only('worked')), words);
    strict_1.default.throws(() => made((layout) => only('worked')(layout).map((block) => block.kind === 'worked' ? { ...block, fieldId: usd.total } : block)), words);
    strict_1.default.throws(() => made((layout) => {
        const table = linkedOf(layout);
        table.columns = [{ fieldId: usd.partField('name'), label: 'Name' }];
        delete table.sum;
        delete table.lines;
        return [
            layout[0],
            table,
            ...layout.filter((block) => block.kind === 'field' && block.fieldId === usd.field('discount')),
        ];
    }), words);
    strict_1.default.ok(made((layout) => layout, 'USD'), 'a paper in its own currency');
});
(0, node_test_1.default)('the owner alone says which stages are left out, and the approver reads it', () => {
    const staged = (marked) => {
        const types = {
            kind: 'changeSet',
            patches: [...linked_paper_design_js_1.JOB.type, linked_paper_design_js_1.JOB.stages(marked)],
        };
        return { types, design: apply(base, types) };
    };
    const told = (marked, leaveOutStages) => {
        const { design } = staged(marked);
        const change = {
            ...linked_paper_design_js_1.JOB.edit,
            linked: { ...linked_paper_design_js_1.JOB.edit.linked, ...(leaveOutStages && { leaveOutStages }) },
        };
        const paper = linked_paper_design_js_1.JOB.paper(design, change);
        const lines = JSON.stringify((0, render_js_1.renderReleaseDiff)({
            diff: { changes: [] },
            storage: [],
            from: (0, three_in_one_setup_js_1.normalized)(design),
            to: (0, three_in_one_setup_js_1.normalized)(apply(design, paper)),
        }));
        return { paper, lines };
    };
    const all = told(false);
    strict_1.default.equal(linkedOf(all.paper.layout).leaveOut, undefined);
    strict_1.default.match(all.lines, /in every stage, each with its stage beside it/u);
    strict_1.default.match(told(true).lines, /in every stage, cancelled ones too, each with its stage beside it/u);
    const some = told(true, ['cancelled']);
    strict_1.default.deepEqual(linkedOf(some.paper.layout).leaveOut, [
        'northstar.app:state.custom_section_cancelled',
    ]);
    strict_1.default.match(some.lines, /without those in stage “Cancelled”/u);
    strict_1.default.doesNotMatch(some.lines, /in every stage/u);
    // Saved, the form opens it again with the same stage.
    const saved = apply(staged(true).design, some.paper);
    const [target] = (0, linked_paper_design_js_1.paperTargets)(saved).filter(({ entityId }) => entityId === linked_paper_design_js_1.JOB.entity);
    strict_1.default.ok((0, document_template_draft_js_1.canReviseTemplateInForm)(target.templates[0], target));
    strict_1.default.deepEqual(linked_paper_design_js_1.JOB.paper(saved, {
        template: some.paper.templateId,
        heading: 'Offer',
    }).layout.slice(1), some.paper.layout.slice(1));
    strict_1.default.throws(() => told(true, ['Scrapped']), /has no stage "Scrapped"/u);
    strict_1.default.throws(() => (0, combined_business_js_1.installableRelease)([
        parsed(staged(true).types),
        parsed({
            ...some.paper,
            layout: some.paper.layout.map((block) => block.kind === 'linkedTable'
                ? {
                    ...block,
                    leaveOut: ['planned', 'loaded', 'cancelled'].map((state) => `northstar.app:state.custom_section_${state}`),
                }
                : block),
        }),
    ]), /every stage is left out/u);
});
(0, node_test_1.default)('a sum is exact and an empty amount adds nothing', () => {
    strict_1.default.equal((0, document_linked_sources_js_1.exactSum)(['2400.00', '1500.00', '700.00'], 2), '4600.00');
    strict_1.default.equal((0, document_linked_sources_js_1.exactSum)(['0.1', '0.2', null, '-30'], 2), '-29.70');
    strict_1.default.equal((0, document_linked_sources_js_1.exactSum)(['99999999999999999999.99', '0.01'], 2), '100000000000000000000.00');
    strict_1.default.equal((0, document_linked_sources_js_1.exactSum)([], 2), '0.00');
    strict_1.default.throws(() => (0, document_linked_sources_js_1.exactSum)(['1e3'], 2));
    strict_1.default.throws(() => (0, document_linked_sources_js_1.exactSum)([undefined], 2));
});
(0, node_test_1.default)('every set of records behind a figure is found, a total of totals too', () => {
    const inner = {
        fieldId: 'a.b:field.cost',
        lineEntityId: 'a.b:entity.line',
        relationId: 'a.b:relation.line_part',
        aggregandFieldId: 'a.b:field.line_cost',
        precision: 20,
        scale: 2,
        lineQueryId: 'a.b:query.line_list',
    };
    const outer = {
        ...inner,
        fieldId: 'a.b:field.total',
        relationId: 'a.b:relation.part_job',
        lineQueryId: 'a.b:query.part_list',
        aggregandTotal: inner,
    };
    const derived = {
        fieldId: 'a.b:field.grand',
        precision: 20,
        scale: 2,
        rounding: 'halfAwayFromZero',
        expression: { kind: 'field', fieldId: outer.fieldId },
    };
    strict_1.default.deepEqual((0, linked_paper_js_1.paperPathsOf)({ rollups: [outer], derivedTotals: [derived] }, derived.fieldId).map(({ queryId, path }) => ({ queryId, path })), [
        { queryId: 'a.b:query.part_list', path: ['a.b:relation.part_job'] },
        {
            queryId: 'a.b:query.line_list',
            path: ['a.b:relation.line_part', 'a.b:relation.part_job'],
        },
    ]);
});
(0, node_test_1.default)('rows under rows and a sum are drawn over pages; a plain table is as before', async () => {
    const input = {
        name: 'Company',
        identity: 'J-1',
        paper: 'LETTER',
        ink: '#111111',
        accent: '#222222',
        logoDataUri: null,
        pageNumbers: true,
    };
    const rows = Array.from({ length: 30 }, (_, n) => [`Section ${n}`, '1.00']);
    const bytes = await (0, document_pdf_js_1.renderDocumentPdf)({
        ...input,
        blocks: [
            {
                kind: 'table',
                title: 'Sections',
                columns: ['Name', 'Price'],
                rows,
                total: ['Total', '30.00'],
                under: {
                    columns: ['What'],
                    rows: rows.map((_, n) => [[`Part ${n}a`], [`Part ${n}b`]]),
                },
            },
        ],
    }, AbortSignal.timeout(20_000));
    const text = (0, document_pdf_text_js_1.documentPdfText)(bytes);
    const at = (words) => text.indexOf(words);
    strict_1.default.ok(at('Section 0') < at('Part 0a') && at('Part 0b') < at('Section 1'));
    strict_1.default.ok(at('Part 29b') > 0 && text.lastIndexOf('30.00') > at('Part 29b'));
    // One record with lines over two pages: the second page starts with the
    // lines' own heading, never with the headings of the record above them.
    const long = (0, document_pdf_text_js_1.documentPdfText)(await (0, document_pdf_js_1.renderDocumentPdf)({
        ...input,
        blocks: [
            {
                kind: 'table',
                title: 'Sections',
                columns: ['Name', 'Price'],
                rows: [['Frame', '1.00']],
                under: {
                    columns: ['What'],
                    rows: [Array.from({ length: 60 }, (_, n) => [`Bolt ${n}`])],
                },
            },
        ],
    }, AbortSignal.timeout(20_000)));
    // Tall headings of the lines go to the next page with their first line.
    const heading = 'Quantity to be delivered on site before the agreed hour by the haulier';
    for (let above = 28; above < 36; above++) {
        // Each page ends with its number.
        const pages = (0, document_pdf_text_js_1.documentPdfText)(await (0, document_pdf_js_1.renderDocumentPdf)({
            ...input,
            blocks: [
                {
                    kind: 'table',
                    title: 'Sections',
                    columns: ['Name', 'Price'],
                    rows: Array.from({ length: above }, (_, n) => [`S${n}`, '1.00']),
                    under: {
                        columns: Array.from({ length: 6 }, () => heading),
                        rows: Array.from({ length: above }, (_, n) => n === above - 1 ? [Array.from({ length: 6 }, () => 'x')] : []),
                    },
                },
            ],
        }, AbortSignal.timeout(20_000))).split(/\d+ \/ \d+/u);
        const at = pages.findIndex((page) => page.includes(`S${above - 1}\n`));
        strict_1.default.ok(pages[at].includes('haulier') && pages[at].includes('x\n'), `${above} rows above: the last row, its headings and its line`);
    }
    strict_1.default.equal(long.split('What').length - 1, 2, long);
    strict_1.default.equal(long.split('Price').length - 1, 1, long);
    // Digest of the same plain paper drawn by b07ff7aaa, before this packet.
    const before = await (0, document_pdf_js_1.renderDocumentPdf)({
        ...input,
        blocks: [
            { kind: 'heading', text: 'Quote' },
            { kind: 'text', text: 'Name: Gate' },
            {
                kind: 'table',
                title: 'Lines',
                columns: ['Name', 'Price'],
                rows: rows.concat(rows),
            },
        ],
    }, AbortSignal.timeout(20_000));
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256').update(before).digest('hex'), 'dfdd1237b4d192b3d921fe0ec6cc8aebb345b5f4a90451f8937f4b5651f69c0e');
});
(0, node_test_1.default)('the approver reads which role a printed figure keeps out of the paper, whichever comes first', () => {
    const plain = (0, three_in_one_setup_js_1.normalized)(authored);
    const printed = (0, three_in_one_setup_js_1.normalized)(apply(authored, linked_paper_design_js_1.JOB.paper(authored)));
    const own = (definition, part = linked_paper_design_js_1.JOB.partEntity) => ({
        ...definition,
        staffRoles: [
            { roleKey: 'fitter', label: 'Fitter', applicationPermissions: [] },
        ],
        roleReads: [
            {
                schemaVersion: 'v6',
                roleKey: 'fitter',
                entityId: part,
                ownRelationId: 'northstar.app:relation.custom_section_fitter',
            },
        ],
    });
    const told = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from,
        to,
    })).includes('“Fitter” sees only its own records of Section, so “Agreed total” is not shown to it, and “Job paper”, made by somebody else, does not open for it.'.replaceAll('"', '\\"'));
    // The paper comes after the restriction, then the restriction after it.
    strict_1.default.ok(told(own(plain), own(printed)));
    strict_1.default.ok(told(printed, own(printed)));
    // Nothing new, nothing kept from a role, or records of another type.
    strict_1.default.ok(!told(own(printed), own(printed)));
    strict_1.default.ok(!told(plain, printed));
    strict_1.default.ok(!told(plain, own(printed, linked_paper_design_js_1.JOB.entity)));
});
(0, node_test_1.default)('a customer link names the stage that a paper prints beside a record', () => {
    const types = {
        kind: 'changeSet',
        patches: [...linked_paper_design_js_1.JOB.type, linked_paper_design_js_1.JOB.stages(false)],
    };
    const design = apply(base, types);
    const stage = (0, linked_paper_design_js_1.stageField)('custom_section');
    const link = (leaveOutStages, change = (ids) => ids) => {
        const paper = linked_paper_design_js_1.JOB.paper(design, {
            ...linked_paper_design_js_1.JOB.edit,
            linked: { ...linked_paper_design_js_1.JOB.edit.linked, leaveOutStages },
        });
        const drawn = apply(design, paper);
        const drafted = (0, customer_link_js_1.draftCustomerLink)((0, linked_paper_design_js_1.paperOffers)(drawn).customerLinkTargets ?? [], {
            kind: 'declareCustomerLink',
            revisionId: paper.revisionId,
            label: 'Show the job',
            contactRelationId: linked_paper_design_js_1.JOB.customer,
            maximumLifetimeHours: 2,
        });
        const { purpose } = drafted;
        purpose.disclosedFieldIds = change(purpose.disclosedFieldIds);
        return {
            ids: purpose.disclosedFieldIds,
            release: () => (0, combined_business_js_1.installableRelease)([parsed(types), parsed(paper), parsed(drafted)]),
            told: () => JSON.stringify((0, render_js_1.renderReleaseDiff)({
                diff: { changes: [] },
                storage: [],
                from: (0, three_in_one_setup_js_1.normalized)(drawn),
                to: (0, three_in_one_setup_js_1.normalized)(apply(drawn, drafted)),
            })),
        };
    };
    const all = link([]);
    strict_1.default.ok(all.ids.includes(stage), 'the drafted link names the stage');
    strict_1.default.ok(all.release());
    strict_1.default.match(all.told(), /Stage of Section/u);
    strict_1.default.throws(() => link([], (ids) => ids.filter((id) => id !== stage)).release(), /prints the stage beside each record/u);
    // With a stage left out none is printed, and none is asked for.
    const some = link(['Cancelled']);
    strict_1.default.ok(!some.ids.includes(stage));
    strict_1.default.ok(some.release());
    strict_1.default.doesNotMatch(some.told(), /Stage of/u);
});
(0, node_test_1.default)('columns that hold more values than a paper compares are refused in words', () => {
    const made = (count) => {
        const moments = Array.from({ length: count }, (_, n) => ({
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: linked_paper_design_js_1.JOB.partEntity },
            fieldId: linked_paper_design_js_1.JOB.partField(`moment_${n}`),
            label: `Moment ${n}`,
            required: false,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        }));
        const types = { kind: 'changeSet', patches: [...linked_paper_design_js_1.JOB.type, ...moments] };
        const paper = structuredClone(linked_paper_design_js_1.JOB.paper(apply(base, types)));
        const table = linkedOf(paper.layout);
        table.columns = moments.map(({ fieldId, label }) => ({ fieldId, label }));
        delete table.sum;
        return (0, combined_business_js_1.installableRelease)([parsed(types), parsed(paper)]);
    };
    strict_1.default.ok(made(5));
    strict_1.default.throws(() => made(6), /“Section”: its columns hold 54 stored values of each record and a paper compares at most 50/u);
});
