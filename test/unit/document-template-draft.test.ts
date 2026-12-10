// DRAFTER-COVERAGE slice 1: the drafter edits a document template as a
// structured change over listed targets, turned into the member by the screen
// form's own builder (docs/design-notes/DRAFTER-COVERAGE.md section 2).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import {
  DRAFTER_EXCEPTIONS,
  DRAFTER_KIND_NAMES,
  applyCustomizationPatches,
  customizationTargets,
  draftDocumentTemplate,
  draftDocumentTemplateRetirement,
  draftPatchFromRequest,
  draftingSystemPrompt,
  parseCustomizationPatch,
  templatePatchFromForm,
  type DocumentTemplateTarget,
} from '../../packages/customization/src/index.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { DRAFT_CUSTOMIZATION_TOOL } from '../../packages/customization/src/ai-draft.js';

const queryId = 'northstar.app:query.work_get';
const linesQueryId = 'northstar.app:query.work_lines_list';
const relationId = 'northstar.app:relation.work_lines_parent';
const number = 'northstar.app:field.work_number';
const customer = 'northstar.app:field.work_customer';
const po = 'northstar.app:field.work_customer_po';
const secret = 'northstar.app:field.work_cost';
const description = 'northstar.app:field.work_lines_description';
const amount = 'northstar.app:field.work_lines_amount';

const revision: DocumentTemplateRevision = {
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

const target: DocumentTemplateTarget = {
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

const edit = (templateEdit: Record<string, unknown>) => ({
  kind: 'addDocumentTemplateRevision',
  entity: target.entityId,
  templateEdit,
});

test('"customer PO on invoices" revises the listed template and keeps everything else (C2)', () => {
  const member = draftDocumentTemplate(
    [target],
    edit({ template: revision.templateId, addFields: [po] }),
  );
  assert.equal(member.templateId, revision.templateId);
  assert.equal(member.previousRevisionId, revision.revisionId);
  assert.notEqual(member.revisionId, revision.revisionId);
  assert.equal(member.documentKind, 'invoice');
  assert.deepEqual(member.format, revision.format);
  assert.deepEqual(member.layout, [
    ...revision.layout.slice(0, 4),
    { kind: 'field', fieldId: po, label: 'Customer PO' },
    revision.layout[4],
  ]);
  assert.equal(parseCustomizationPatch(member).status, 'parsed');
});

test('the drafter and the screen form produce the same member for the same choices', () => {
  const drafted = draftDocumentTemplate(
    [target],
    edit({
      template: revision.templateId,
      removeFields: [customer],
      table: { relation: relationId, columns: [description, amount] },
      format: { pageSize: 'A4' },
    }),
  );
  const form = templatePatchFromForm(
    {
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
    },
    target,
  );
  assert.deepEqual({ ...drafted, revisionId: '' }, { ...form, revisionId: '' });
});

test('a field the target does not list is refused, in the header and in the table (C1)', () => {
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({ template: revision.templateId, addFields: [secret] }),
      ),
    /Choose a field from the selected source/u,
  );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({ template: revision.templateId, identityField: secret }),
      ),
    /Choose the source of the issued number/u,
  );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({
          template: revision.templateId,
          table: { relation: relationId, columns: [secret] },
        }),
      ),
    /Choose a field from the selected source/u,
  );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({
          template: revision.templateId,
          table: {
            relation: 'northstar.app:relation.other',
            columns: [amount],
          },
        }),
      ),
    /Choose a line table listed/u,
  );
});

test('unlisted templates and record types, a changed kind and an incomplete new template are refused', () => {
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({ template: 'northstar.app:template.custom_other' }),
      ),
    /Choose an active template listed/u,
  );
  assert.throws(
    () =>
      draftDocumentTemplate([target], {
        ...edit({}),
        entity: 'northstar.app:entity.other',
      }),
    /Choose a record type listed/u,
  );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({ template: revision.templateId, documentKind: 'quote' }),
      ),
    /document kind cannot change/u,
  );
  assert.throws(
    () => draftDocumentTemplate([target], edit({ label: 'Quote' })),
    /A new template needs/u,
  );
  // Text is plain data bounded by the member's own limit; no markup key exists.
  assert.throws(() =>
    draftDocumentTemplate(
      [target],
      edit({ template: revision.templateId, html: '<script>' }),
    ),
  );
});

test('a template customer links publish is not drafted; the form is named (C3)', () => {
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
    () =>
      draftDocumentTemplate(
        [linked],
        edit({ template: revision.templateId, addFields: [po] }),
      ),
    () =>
      draftDocumentTemplateRetirement([linked], {
        kind: 'retireDocumentTemplate',
        templateId: revision.templateId,
      }),
  ])
    assert.throws(
      draft,
      /Customer links publish “Work invoice” \(View invoice\)/u,
    );
});

test('retiring names the listed active revision', () => {
  assert.deepEqual(
    draftDocumentTemplateRetirement([target], {
      kind: 'retireDocumentTemplate',
      templateId: revision.templateId,
    }),
    {
      kind: 'retireDocumentTemplate',
      schemaVersion: 'northstar.document-template-retire/v1',
      templateId: revision.templateId,
      previousRevisionId: revision.revisionId,
    },
  );
  assert.throws(
    () =>
      draftDocumentTemplateRetirement([target], {
        kind: 'retireDocumentTemplate',
        templateId: 'northstar.app:template.custom_gone',
      }),
    /Choose an active template listed for retirement/u,
  );
});

test('both template kinds are drafted: their exceptions are gone', () => {
  for (const kind of [
    'addDocumentTemplateRevision',
    'retireDocumentTemplate',
  ] as const) {
    assert.ok(!(kind in DRAFTER_EXCEPTIONS), kind);
    assert.ok(DRAFTER_KIND_NAMES.includes(kind), kind);
  }
});

const application = normalizeApplicationPackage(
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as unknown,
) as unknown as Record<string, unknown>;
const invoice = 'northstar.app:entity.customer_invoice';
const f = (local: string) => `northstar.app:field.customer_invoice_${local}`;

test('end to end: the drafter creates an invoice template on the release, then revises it', async () => {
  const targets = customizationTargets(
    application as unknown as Parameters<typeof customizationTargets>[0],
  );
  const prompt = draftingSystemPrompt(targets);
  assert.match(prompt, /Document template targets/u);
  assert.ok(prompt.includes(`${f('number')} "Invoice number"`));
  const create = {
    kind: 'addDocumentTemplateRevision',
    entity: invoice,
    templateEdit: {
      label: 'Customer invoice',
      documentKind: 'invoice',
      identityField: f('number'),
      heading: 'Invoice',
      fields: [f('number'), f('customer_party_id'), f('due_date')],
      table: {
        relation: 'northstar.app:relation.customer_invoice_line_invoice',
        columns: [
          'northstar.app:field.customer_invoice_line_item_id',
          'northstar.app:field.customer_invoice_line_amount',
        ],
      },
    },
  };
  const drafted = await draftPatchFromRequest(
    scriptedDrafter([
      () => ({
        text: '',
        toolCalls: [
          { id: 'draft', name: DRAFT_CUSTOMIZATION_TOOL, input: create },
        ],
      }),
    ]),
    'Make an invoice template with the customer and due date and the lines.',
    targets,
  );
  assert.equal(drafted.status, 'parsed', JSON.stringify(drafted));
  if (drafted.status !== 'parsed') return;
  const applied = applyCustomizationPatches(application, [drafted.patch]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  if (applied.status !== 'applied') return;

  const after = customizationTargets(
    applied.authored as unknown as Parameters<typeof customizationTargets>[0],
  );
  const listed = after.documentTemplateTargets?.find(
    ({ entityId }) => entityId === invoice,
  )?.templates[0];
  assert.ok(listed, 'the new template is listed for revision');
  const revise = draftPatchFromRequest(
    scriptedDrafter([
      () => ({
        text: '',
        toolCalls: [
          {
            id: 'revise',
            name: DRAFT_CUSTOMIZATION_TOOL,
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
    ]),
    'Show the payment terms on invoices.',
    after,
  );
  const revised = await revise;
  assert.equal(revised.status, 'parsed', JSON.stringify(revised));
  if (revised.status !== 'parsed') return;
  const second = applyCustomizationPatches(applied.authored, [revised.patch]);
  assert.equal(second.status, 'applied', JSON.stringify(second));
  assert.deepEqual(
    (revised.patch as { layout: { kind: string; fieldId?: string }[] }).layout
      .filter((block) => block.kind === 'field')
      .map((block) => block.fieldId),
    [f('number'), f('customer_party_id'), f('due_date'), f('payment_terms')],
  );
});
