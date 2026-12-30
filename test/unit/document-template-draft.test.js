"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// DRAFTER-COVERAGE slice 1: the drafter edits a document template as a
// structured change over listed targets, turned into the member by the screen
// form's own builder (docs/design-notes/DRAFTER-COVERAGE.md section 2).
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const document_templates_js_1 = require("../../packages/compiler/src/document-templates.js");
const customer_statement_js_1 = require("../../packages/canonical-model/src/customer-statement.js");
const customer_statement_fixture_js_1 = require("../helpers/customer-statement-fixture.js");
const open_item_account_fixture_js_1 = require("../helpers/open-item-account-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const queryId = 'northstar.app:query.work_get';
const linesQueryId = 'northstar.app:query.work_lines_list';
const relationId = 'northstar.app:relation.work_lines_parent';
const number = 'northstar.app:field.work_number';
const customer = 'northstar.app:field.work_customer';
const po = 'northstar.app:field.work_customer_po';
const secret = 'northstar.app:field.work_cost';
const description = 'northstar.app:field.work_lines_description';
const amount = 'northstar.app:field.work_lines_amount';
const revision = {
    schemaVersion: 'v6',
    entityId: 'northstar.app:entity.work',
    templateId: 'northstar.app:template.custom_work_sheet',
    revisionId: 'northstar.app:revision.custom_first',
    documentKind: 'invoice',
    label: 'Work invoice',
    headerQueryId: queryId,
    identityFieldId: number,
    currencyFieldId: null,
    pageNumbers: true,
    format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [
        { kind: 'heading', text: 'Invoice' },
        { kind: 'text', text: 'Thank you.' },
        { kind: 'field', fieldId: number, label: 'Invoice no.' },
        { kind: 'field', fieldId: customer, label: 'Bill to' },
        {
            kind: 'table',
            label: 'Work done',
            queryId: linesQueryId,
            parentRelationId: relationId,
            currencyFieldId: null,
            columns: [{ fieldId: description, label: 'What' }],
        },
    ],
};
const target = {
    entityId: revision.entityId,
    label: 'Work',
    queries: [
        {
            queryId,
            fields: [
                { fieldId: number, label: 'Number', kind: 'textFieldType' },
                { fieldId: customer, label: 'Customer', kind: 'textFieldType' },
                { fieldId: po, label: 'Customer PO', kind: 'textFieldType' },
            ],
        },
    ],
    tables: [
        {
            queryId: linesQueryId,
            relationId,
            label: 'Lines',
            fields: [
                { fieldId: description, label: 'Description', kind: 'textFieldType' },
                { fieldId: amount, label: 'Amount', kind: 'exactDecimalFieldType' },
            ],
        },
    ],
    templates: [revision],
};
const edit = (templateEdit) => ({
    kind: 'addDocumentTemplateRevision',
    entity: target.entityId,
    templateEdit,
});
(0, node_test_1.default)('"customer PO on invoices" revises the listed template and keeps everything else (C2)', () => {
    const member = (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, addFields: [po] }));
    strict_1.default.equal(member.templateId, revision.templateId);
    strict_1.default.equal(member.previousRevisionId, revision.revisionId);
    strict_1.default.notEqual(member.revisionId, revision.revisionId);
    strict_1.default.equal(member.documentKind, 'invoice');
    strict_1.default.deepEqual(member.format, revision.format);
    strict_1.default.deepEqual(member.layout, [
        ...revision.layout.slice(0, 4),
        { kind: 'field', fieldId: po, label: 'Customer PO' },
        revision.layout[4],
    ]);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(member).status, 'parsed');
});
/** The form as the page of the listed template posts it. */
const filledIn = {
    previousRevisionId: revision.revisionId,
    label: revision.label,
    identity: `${queryId}/${number}`,
    heading: 'Invoice',
    body: 'Thank you.',
    field_0: `${queryId}/${number}`,
    tableLabel: 'Work done',
    column_0: `${linesQueryId}/${relationId}/${description}`,
    column_1: `${linesQueryId}/${relationId}/${amount}`,
    locale: 'en-CA',
    timeZone: 'America/Edmonton',
    currency: 'CAD',
    dateStyle: 'medium',
    pageSize: 'A4',
    numberGrouping: 'on',
    pageNumbers: 'on',
};
(0, node_test_1.default)('the drafter and the screen form produce the same member for the same choices', () => {
    const drafted = (0, index_js_2.draftDocumentTemplate)([target], edit({
        template: revision.templateId,
        removeFields: [customer],
        table: { relation: relationId, columns: [description, amount] },
        format: { pageSize: 'A4' },
    }));
    const form = (0, index_js_2.templatePatchFromForm)(filledIn, target);
    strict_1.default.deepEqual({ ...drafted, revisionId: '' }, { ...form, revisionId: '' });
});
(0, node_test_1.default)('a field the target does not list is refused, in the header and in the table (C1)', () => {
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, addFields: [secret] })), /Choose a field from the selected source/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, identityField: secret })), /Choose the source of the issued number/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({
        template: revision.templateId,
        table: { relation: relationId, columns: [secret] },
    })), /Choose a field from the selected source/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({
        template: revision.templateId,
        table: {
            relation: 'northstar.app:relation.other',
            columns: [amount],
        },
    })), /Choose a line table listed/u);
});
(0, node_test_1.default)('nor does the page’s own form take one, in the header or in a column', () => {
    for (const field of [
        { field_1: `${queryId}/${secret}` },
        { column_1: `${linesQueryId}/${relationId}/${secret}` },
    ])
        strict_1.default.throws(() => (0, index_js_2.templatePatchFromForm)({ ...filledIn, ...field }, target), /Choose a field from the selected source/u);
});
(0, node_test_1.default)('unlisted templates and record types, a changed kind and an incomplete new template are refused', () => {
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: 'northstar.app:template.custom_other' })), /Choose an active template listed/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], {
        ...edit({}),
        entity: 'northstar.app:entity.other',
    }), /Choose a record type listed/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, documentKind: 'quote' })), /document kind cannot change/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ label: 'Quote' })), /A new template needs/u);
    // Text is plain data bounded by the member's own limit; no markup key exists.
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, html: '<script>' })));
});
(0, node_test_1.default)('a template customer links publish is not drafted; the form is named (C3)', () => {
    const linked = {
        ...target,
        linkedPublications: [
            {
                revisionId: revision.revisionId,
                definitionId: 'northstar.app:link.custom_view',
                label: 'View invoice',
            },
        ],
    };
    for (const draft of [
        () => (0, index_js_2.draftDocumentTemplate)([linked], edit({ template: revision.templateId, addFields: [po] })),
        () => (0, index_js_2.draftDocumentTemplateRetirement)([linked], {
            kind: 'retireDocumentTemplate',
            templateId: revision.templateId,
        }),
    ])
        strict_1.default.throws(draft, /Customer links publish “Work invoice” \(View invoice\)/u);
});
(0, node_test_1.default)('retiring names the listed active revision', () => {
    strict_1.default.deepEqual((0, index_js_2.draftDocumentTemplateRetirement)([target], {
        kind: 'retireDocumentTemplate',
        templateId: revision.templateId,
    }), {
        kind: 'retireDocumentTemplate',
        schemaVersion: 'northstar.document-template-retire/v1',
        templateId: revision.templateId,
        previousRevisionId: revision.revisionId,
    });
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplateRetirement)([target], {
        kind: 'retireDocumentTemplate',
        templateId: 'northstar.app:template.custom_gone',
    }), /Choose an active template listed for retirement/u);
});
(0, node_test_1.default)('both template kinds are drafted: their exceptions are gone', () => {
    for (const kind of [
        'addDocumentTemplateRevision',
        'retireDocumentTemplate',
    ]) {
        strict_1.default.ok(!(kind in index_js_2.DRAFTER_EXCEPTIONS), kind);
        strict_1.default.ok(index_js_2.DRAFTER_KIND_NAMES.includes(kind), kind);
    }
});
const application = (0, index_js_1.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
const invoice = 'northstar.app:entity.customer_invoice';
const f = (local) => `northstar.app:field.customer_invoice_${local}`;
(0, node_test_1.default)('end to end: the drafter creates an invoice template on the release, then revises it', async () => {
    const targets = (0, index_js_2.customizationTargets)(application);
    const prompt = (0, index_js_2.draftingSystemPrompt)(targets);
    strict_1.default.match(prompt, /Document template targets/u);
    strict_1.default.ok(prompt.includes(`${f('number')} "Invoice number"`));
    const create = {
        kind: 'addDocumentTemplateRevision',
        entity: invoice,
        templateEdit: {
            label: 'Customer invoice',
            documentKind: 'invoice',
            identityField: f('number'),
            heading: 'Invoice',
            fields: [f('number'), f('invoice_date'), f('due_date')],
            table: {
                relation: 'northstar.app:relation.customer_invoice_line_invoice',
                columns: [
                    'northstar.app:field.customer_invoice_line_line_number',
                    'northstar.app:field.customer_invoice_line_amount',
                ],
            },
        },
    };
    const drafted = await (0, index_js_2.draftPatchFromRequest)((0, drafting_kind_choice_js_1.scriptedDrafter)([
        () => ({
            text: '',
            toolCalls: [
                { id: 'draft', name: ai_draft_js_1.DRAFT_CUSTOMIZATION_TOOL, input: create },
            ],
        }),
    ]), 'Make an invoice template with its date and due date and the lines.', targets);
    strict_1.default.equal(drafted.status, 'parsed', JSON.stringify(drafted));
    if (drafted.status !== 'parsed')
        return;
    const applied = (0, index_js_2.applyCustomizationPatches)(application, [drafted.patch]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    if (applied.status !== 'applied')
        return;
    const after = (0, index_js_2.customizationTargets)(applied.authored);
    const listed = after.documentTemplateTargets?.find(({ entityId }) => entityId === invoice)?.templates[0];
    strict_1.default.ok(listed, 'the new template is listed for revision');
    const revise = (0, index_js_2.draftPatchFromRequest)((0, drafting_kind_choice_js_1.scriptedDrafter)([
        () => ({
            text: '',
            toolCalls: [
                {
                    id: 'revise',
                    name: ai_draft_js_1.DRAFT_CUSTOMIZATION_TOOL,
                    input: {
                        kind: 'addDocumentTemplateRevision',
                        entity: invoice,
                        templateEdit: {
                            template: listed.templateId,
                            addFields: [f('payment_terms')],
                        },
                    },
                },
            ],
        }),
    ]), 'Show the payment terms on invoices.', after);
    const revised = await revise;
    strict_1.default.equal(revised.status, 'parsed', JSON.stringify(revised));
    if (revised.status !== 'parsed')
        return;
    const second = (0, index_js_2.applyCustomizationPatches)(applied.authored, [revised.patch]);
    strict_1.default.equal(second.status, 'applied', JSON.stringify(second));
    strict_1.default.deepEqual(revised.patch.layout
        .filter((block) => block.kind === 'field')
        .map((block) => block.fieldId), [f('number'), f('invoice_date'), f('due_date'), f('payment_terms')]);
});
// ---------------------------------------------------------- fix round 1
const labelsOf = (member) => Object.fromEntries(member.layout
    .filter((b) => b.kind === 'field')
    .map((b) => [b.fieldId, b.label]));
const withTemplate = (changes, t = target) => {
    const rev = { ...revision, ...changes };
    return [{ ...t, templates: [rev] }, rev];
};
(0, node_test_1.default)('the line currency survives an edit of the table, and null clears it on purpose', () => {
    const [t, rev] = withTemplate({
        layout: revision.layout.map((b) => b.kind === 'table'
            ? {
                ...b,
                currencyFieldId: amount,
                columns: [
                    { fieldId: description, label: 'What' },
                    { fieldId: amount, label: 'Cost' },
                ],
            }
            : b),
    });
    const table = (m) => m.layout.find((b) => b.kind === 'table');
    const kept = (0, index_js_2.draftDocumentTemplate)([t], edit({
        template: rev.templateId,
        table: { relation: relationId, columns: [amount, description] },
    }));
    strict_1.default.equal(table(kept).currencyFieldId, amount);
    const cleared = (0, index_js_2.draftDocumentTemplate)([t], edit({
        template: rev.templateId,
        table: {
            relation: relationId,
            columns: [description, amount],
            currencyField: null,
        },
    }));
    strict_1.default.equal(table(cleared).currencyFieldId, null);
});
(0, node_test_1.default)('renamed labels follow their field after a removal, a reorder and a column change (shared builder)', () => {
    const [t, rev] = withTemplate({
        layout: [
            { kind: 'heading', text: 'Invoice' },
            { kind: 'field', fieldId: number, label: 'A' },
            { kind: 'field', fieldId: customer, label: 'B' },
            { kind: 'field', fieldId: po, label: 'C' },
            {
                kind: 'table',
                label: 'Work done',
                queryId: linesQueryId,
                parentRelationId: relationId,
                currencyFieldId: null,
                columns: [
                    { fieldId: description, label: 'X' },
                    { fieldId: amount, label: 'Y' },
                ],
            },
        ],
    });
    const removed = (0, index_js_2.draftDocumentTemplate)([t], edit({ template: rev.templateId, removeFields: [number] }));
    strict_1.default.deepEqual(labelsOf(removed), { [customer]: 'B', [po]: 'C' });
    const reordered = (0, index_js_2.draftDocumentTemplate)([t], edit({ template: rev.templateId, fields: [po, number, customer] }));
    strict_1.default.deepEqual(labelsOf(reordered), {
        [po]: 'C',
        [number]: 'A',
        [customer]: 'B',
    });
    const columns = (m) => m.layout.find((b) => b.kind === 'table').columns.map((c) => `${c.fieldId}=${c.label}`);
    const inserted = (0, index_js_2.draftDocumentTemplate)([t], edit({
        template: rev.templateId,
        table: { relation: relationId, columns: [description, amount] },
    }));
    strict_1.default.deepEqual(columns(inserted), [`${description}=X`, `${amount}=Y`]);
    const only = (0, index_js_2.draftDocumentTemplate)([t], edit({
        template: rev.templateId,
        table: { relation: relationId, columns: [amount] },
    }));
    strict_1.default.deepEqual(columns(only), [`${amount}=Y`]);
    // The form builder keeps the same labels for the same choices.
    const form = (0, index_js_2.templatePatchFromForm)({
        previousRevisionId: rev.revisionId,
        label: rev.label,
        identity: `${queryId}/${number}`,
        heading: 'Invoice',
        field_0: `${queryId}/${customer}`,
        field_1: `${queryId}/${po}`,
        locale: 'en-CA',
        timeZone: 'UTC',
        currency: 'CAD',
        dateStyle: 'medium',
        pageSize: 'LETTER',
    }, t);
    strict_1.default.deepEqual(labelsOf(form), { [customer]: 'B', [po]: 'C' });
});
const second = {
    queryId: 'northstar.app:query.work_lines_list_b',
    relationId,
    label: 'Lines B',
    fields: [
        { fieldId: description, label: 'Description', kind: 'textFieldType' },
        { fieldId: secret, label: 'Cost', kind: 'textFieldType' },
    ],
};
const queryB = {
    queryId: 'northstar.app:query.work_get_b',
    fields: [
        { fieldId: number, label: 'Number', kind: 'textFieldType' },
        { fieldId: secret, label: 'Cost', kind: 'textFieldType' },
    ],
};
const twoQueries = {
    ...target,
    queries: [...target.queries, queryB],
    tables: [...target.tables, second],
};
(0, node_test_1.default)("with two queries the drafter keeps the template's, picks the one that covers, or refuses plainly", () => {
    const rev = revision;
    // Revising keeps the prior table's query although another lists the column.
    const kept = (0, index_js_2.draftDocumentTemplate)([twoQueries], edit({
        template: rev.templateId,
        table: { relation: relationId, columns: [description] },
    }));
    strict_1.default.equal(kept.layout.find((b) => b.kind === 'table')
        .queryId, linesQueryId);
    // A column only the second query lists chooses the second.
    const [t2, rev2] = withTemplate({ layout: [revision.layout[0]] }, twoQueries);
    const chosen = (0, index_js_2.draftDocumentTemplate)([t2], edit({
        template: rev2.templateId,
        table: { relation: relationId, columns: [secret] },
    }));
    strict_1.default.equal(chosen.layout.find((b) => b.kind === 'table')
        .queryId, second.queryId);
    // Both list the column and nothing prior: refused until a query is named.
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([t2], edit({
        template: rev2.templateId,
        table: { relation: relationId, columns: [description] },
    })), /More than one line table lists all of those fields/u);
    const named = (0, index_js_2.draftDocumentTemplate)([t2], edit({
        template: rev2.templateId,
        table: {
            relation: relationId,
            query: second.queryId,
            columns: [description],
        },
    }));
    strict_1.default.equal(named.layout.find((b) => b.kind === 'table')
        .queryId, second.queryId);
    // No single table lists a mix of both queries' columns.
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([t2], edit({
        template: rev2.templateId,
        table: { relation: relationId, columns: [amount, secret] },
    })), /No single line table lists all of those fields/u);
    // Creating: the header query is chosen the same way.
    const create = (extra) => (0, index_js_2.draftDocumentTemplate)([twoQueries], edit({
        label: 'New',
        documentKind: 'invoice',
        identityField: number,
        fields: [number],
        ...extra,
    }));
    strict_1.default.throws(() => create({}), /More than one header query lists/u);
    strict_1.default.equal(create({ fields: [number, po] }).headerQueryId, queryId);
    strict_1.default.equal(create({ fields: [number, secret] }).headerQueryId, queryB.queryId);
    strict_1.default.equal(create({ query: queryB.queryId }).headerQueryId, queryB.queryId);
    strict_1.default.throws(() => create({ query: 'northstar.app:query.nope' }));
});
(0, node_test_1.default)('removing a field the template does not show is refused in a plain sentence', () => {
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, removeFields: [po] })), /does not show .* so it cannot be removed/u);
});
(0, node_test_1.default)('a create date format has one default for the form and the drafter', () => {
    const created = (0, index_js_2.draftDocumentTemplate)([target], edit({ label: 'New', documentKind: 'invoice', identityField: number }));
    strict_1.default.equal(created.format.dateStyle, index_js_2.DEFAULT_TEMPLATE_DATE_STYLE);
    strict_1.default.match((0, node_fs_1.readFileSync)('apps/web/src/customize-screen.ts', 'utf8'), /format\.dateStyle \?\? DEFAULT_TEMPLATE_DATE_STYLE/u);
});
(0, node_test_1.default)('an id that is not exactly a listed one never reaches the builder', () => {
    for (const bad of [`${number}/x`, `${queryId}/${po}`, `${po} `, '../' + po])
        strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, addFields: [bad] })), /Choose a field from the selected source/u, bad);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({
        template: revision.templateId,
        table: { relation: relationId, columns: [`${description}/x`] },
    })), /Choose a field from the selected source/u);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([target], edit({ template: revision.templateId, currencyField: `${po}/x` })), /Choose a field from the selected source/u);
});
(0, node_test_1.default)('an unrelated edit on a template that shows a field twice succeeds; only added duplicates are refused', () => {
    const [t, rev] = withTemplate({
        layout: [
            { kind: 'heading', text: 'Invoice' },
            { kind: 'field', fieldId: number, label: 'One' },
            { kind: 'field', fieldId: number, label: 'Two' },
        ],
    });
    const member = (0, index_js_2.draftDocumentTemplate)([t], edit({ template: rev.templateId, heading: 'Bill' }));
    strict_1.default.deepEqual(labelsOf(member), { [number]: 'Two' });
    strict_1.default.equal(member.layout.filter((b) => b.kind === 'field').length, 2);
    strict_1.default.deepEqual(member.layout.filter((b) => b.kind === 'field').map((b) => b.label), ['One', 'Two']);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([t], edit({ template: rev.templateId, fields: [number, number] })), /Show each header field once/u);
});
(0, node_test_1.default)('a drafted customerStatement revision keeps its source and compiles', () => {
    const { authored } = (0, open_item_account_fixture_js_1.accountFixture)();
    const renamed = JSON.parse(JSON.stringify(authored)
        .replaceAll('custom_fee_note', 'custom_rental_invoice')
        .replaceAll('custom_receipt', 'custom_rental_remittance'));
    const release = (0, index_js_1.normalizeApplicationPackage)(renamed);
    strict_1.default.ok(release.languageVersion === 'v6');
    const template = (0, customer_statement_fixture_js_1.customerStatementTemplate)('ed1d4001-6661-4073-8135-b80000000001', 'rental_invoice');
    const choices = (record, prefix) => Object.keys(record).map((role) => ({
        fieldId: (0, customer_statement_js_1.statementField)(role),
        label: prefix + role,
        kind: record[role],
    }));
    const statement = {
        entityId: customer_statement_js_1.STATEMENT_ENTITY,
        label: 'Statement',
        queries: [
            {
                queryId: customer_statement_js_1.STATEMENT_HEADER,
                fields: choices(customer_statement_js_1.STATEMENT_HEADER_FIELDS, ''),
            },
        ],
        tables: [
            {
                queryId: customer_statement_js_1.STATEMENT_CHILDREN,
                relationId: customer_statement_js_1.STATEMENT_PARENT,
                label: 'Items',
                fields: choices(customer_statement_js_1.STATEMENT_LINE_FIELDS, 'line '),
            },
        ],
        templates: [template],
    };
    const member = (0, index_js_2.draftDocumentTemplate)([statement], {
        kind: 'addDocumentTemplateRevision',
        entity: customer_statement_js_1.STATEMENT_ENTITY,
        templateEdit: { template: template.templateId, heading: 'Statement' },
    });
    strict_1.default.deepEqual(member.statementSource, template.statementSource);
    const revised = {
        ...member,
        schemaVersion: 'v6',
    };
    const compiled = (0, document_templates_js_1.compileDocumentTemplates)({
        ...release,
        documentTemplateRevisions: [template, revised],
        documentTemplatePointers: [
            {
                schemaVersion: 'v6',
                templateId: template.templateId,
                activeRevisionId: revised.revisionId,
            },
        ],
    });
    strict_1.default.equal(compiled.message, undefined, compiled.message);
    strict_1.default.equal(compiled.templates?.revisions.at(-1)?.documentKind, 'customerStatement');
    strict_1.default.throws(() => (0, index_js_2.draftDocumentTemplate)([statement], {
        kind: 'addDocumentTemplateRevision',
        entity: customer_statement_js_1.STATEMENT_ENTITY,
        templateEdit: {
            label: 'Mine',
            documentKind: 'customerStatement',
            identityField: (0, customer_statement_js_1.statementField)('identity'),
        },
    }), /revise a listed one/u);
});
