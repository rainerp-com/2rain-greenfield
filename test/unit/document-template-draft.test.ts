// DRAFTER-COVERAGE slice 1: the drafter edits a document template as a
// structured change over listed targets, turned into the member by the screen
// form's own builder (docs/design-notes/DRAFTER-COVERAGE.md section 2).
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import {
  DEFAULT_TEMPLATE_DATE_STYLE,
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
import { compileDocumentTemplates } from '../../packages/compiler/src/document-templates.js';
import {
  STATEMENT_CHILDREN,
  STATEMENT_HEADER,
  STATEMENT_HEADER_FIELDS,
  STATEMENT_LINE_FIELDS,
  STATEMENT_PARENT,
  STATEMENT_ENTITY,
  statementField,
} from '../../packages/canonical-model/src/customer-statement.js';
import { customerStatementTemplate } from '../helpers/customer-statement-fixture.js';
import { accountFixture } from '../helpers/open-item-account-fixture.js';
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
  const form = templatePatchFromForm(filledIn, target);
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

test('nor does the page’s own form take one, in the header or in a column', () => {
  for (const field of [
    { field_1: `${queryId}/${secret}` },
    { column_1: `${linesQueryId}/${relationId}/${secret}` },
  ])
    assert.throws(
      () => templatePatchFromForm({ ...filledIn, ...field }, target),
      /Choose a field from the selected source/u,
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
  const drafted = await draftPatchFromRequest(
    scriptedDrafter([
      () => ({
        text: '',
        toolCalls: [
          { id: 'draft', name: DRAFT_CUSTOMIZATION_TOOL, input: create },
        ],
      }),
    ]),
    'Make an invoice template with its date and due date and the lines.',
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
    [f('number'), f('invoice_date'), f('due_date'), f('payment_terms')],
  );
});

// ---------------------------------------------------------- fix round 1

const labelsOf = (member: { layout: readonly unknown[] }) =>
  Object.fromEntries(
    (member.layout as { kind: string; fieldId?: string; label?: string }[])
      .filter((b) => b.kind === 'field')
      .map((b) => [b.fieldId, b.label]),
  );
const withTemplate = (
  changes: Partial<DocumentTemplateRevision>,
  t: DocumentTemplateTarget = target,
): [DocumentTemplateTarget, DocumentTemplateRevision] => {
  const rev = { ...revision, ...changes } as DocumentTemplateRevision;
  return [{ ...t, templates: [rev] }, rev];
};

test('the line currency survives an edit of the table, and null clears it on purpose', () => {
  const [t, rev] = withTemplate({
    layout: revision.layout.map((b) =>
      b.kind === 'table'
        ? {
            ...b,
            currencyFieldId: amount,
            columns: [
              { fieldId: description, label: 'What' },
              { fieldId: amount, label: 'Cost' },
            ],
          }
        : b,
    ),
  });
  const table = (m: ReturnType<typeof draftDocumentTemplate>) =>
    m.layout.find((b) => b.kind === 'table') as { currencyFieldId: unknown };
  const kept = draftDocumentTemplate(
    [t],
    edit({
      template: rev.templateId,
      table: { relation: relationId, columns: [amount, description] },
    }),
  );
  assert.equal(table(kept).currencyFieldId, amount);
  const cleared = draftDocumentTemplate(
    [t],
    edit({
      template: rev.templateId,
      table: {
        relation: relationId,
        columns: [description, amount],
        currencyField: null,
      },
    }),
  );
  assert.equal(table(cleared).currencyFieldId, null);
});

test('renamed labels follow their field after a removal, a reorder and a column change (shared builder)', () => {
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
  const removed = draftDocumentTemplate(
    [t],
    edit({ template: rev.templateId, removeFields: [number] }),
  );
  assert.deepEqual(labelsOf(removed), { [customer]: 'B', [po]: 'C' });
  const reordered = draftDocumentTemplate(
    [t],
    edit({ template: rev.templateId, fields: [po, number, customer] }),
  );
  assert.deepEqual(labelsOf(reordered), {
    [po]: 'C',
    [number]: 'A',
    [customer]: 'B',
  });
  const columns = (m: ReturnType<typeof draftDocumentTemplate>) =>
    (
      m.layout.find((b) => b.kind === 'table') as {
        columns: { fieldId: string; label: string }[];
      }
    ).columns.map((c) => `${c.fieldId}=${c.label}`);
  const inserted = draftDocumentTemplate(
    [t],
    edit({
      template: rev.templateId,
      table: { relation: relationId, columns: [description, amount] },
    }),
  );
  assert.deepEqual(columns(inserted), [`${description}=X`, `${amount}=Y`]);
  const only = draftDocumentTemplate(
    [t],
    edit({
      template: rev.templateId,
      table: { relation: relationId, columns: [amount] },
    }),
  );
  assert.deepEqual(columns(only), [`${amount}=Y`]);
  // The form builder keeps the same labels for the same choices.
  const form = templatePatchFromForm(
    {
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
    },
    t,
  );
  assert.deepEqual(labelsOf(form), { [customer]: 'B', [po]: 'C' });
});

const second = {
  queryId: 'northstar.app:query.work_lines_list_b',
  relationId,
  label: 'Lines B',
  fields: [
    { fieldId: description, label: 'Description', kind: 'textFieldType' },
    { fieldId: secret, label: 'Cost', kind: 'textFieldType' },
  ],
} as const;
const queryB = {
  queryId: 'northstar.app:query.work_get_b',
  fields: [
    { fieldId: number, label: 'Number', kind: 'textFieldType' },
    { fieldId: secret, label: 'Cost', kind: 'textFieldType' },
  ],
} as const;
const twoQueries: DocumentTemplateTarget = {
  ...target,
  queries: [...target.queries, queryB],
  tables: [...target.tables, second],
};

test("with two queries the drafter keeps the template's, picks the one that covers, or refuses plainly", () => {
  const rev = revision;
  // Revising keeps the prior table's query although another lists the column.
  const kept = draftDocumentTemplate(
    [twoQueries],
    edit({
      template: rev.templateId,
      table: { relation: relationId, columns: [description] },
    }),
  );
  assert.equal(
    (kept.layout.find((b) => b.kind === 'table') as { queryId: string })
      .queryId,
    linesQueryId,
  );
  // A column only the second query lists chooses the second.
  const [t2, rev2] = withTemplate(
    { layout: [revision.layout[0]!] },
    twoQueries,
  );
  const chosen = draftDocumentTemplate(
    [t2],
    edit({
      template: rev2.templateId,
      table: { relation: relationId, columns: [secret] },
    }),
  );
  assert.equal(
    (chosen.layout.find((b) => b.kind === 'table') as { queryId: string })
      .queryId,
    second.queryId,
  );
  // Both list the column and nothing prior: refused until a query is named.
  assert.throws(
    () =>
      draftDocumentTemplate(
        [t2],
        edit({
          template: rev2.templateId,
          table: { relation: relationId, columns: [description] },
        }),
      ),
    /More than one line table lists all of those fields/u,
  );
  const named = draftDocumentTemplate(
    [t2],
    edit({
      template: rev2.templateId,
      table: {
        relation: relationId,
        query: second.queryId,
        columns: [description],
      },
    }),
  );
  assert.equal(
    (named.layout.find((b) => b.kind === 'table') as { queryId: string })
      .queryId,
    second.queryId,
  );
  // No single table lists a mix of both queries' columns.
  assert.throws(
    () =>
      draftDocumentTemplate(
        [t2],
        edit({
          template: rev2.templateId,
          table: { relation: relationId, columns: [amount, secret] },
        }),
      ),
    /No single line table lists all of those fields/u,
  );
  // Creating: the header query is chosen the same way.
  const create = (extra: Record<string, unknown>) =>
    draftDocumentTemplate(
      [twoQueries],
      edit({
        label: 'New',
        documentKind: 'invoice',
        identityField: number,
        fields: [number],
        ...extra,
      }),
    );
  assert.throws(() => create({}), /More than one header query lists/u);
  assert.equal(create({ fields: [number, po] }).headerQueryId, queryId);
  assert.equal(
    create({ fields: [number, secret] }).headerQueryId,
    queryB.queryId,
  );
  assert.equal(create({ query: queryB.queryId }).headerQueryId, queryB.queryId);
  assert.throws(() => create({ query: 'northstar.app:query.nope' }));
});

test('removing a field the template does not show is refused in a plain sentence', () => {
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({ template: revision.templateId, removeFields: [po] }),
      ),
    /does not show .* so it cannot be removed/u,
  );
});

test('a create date format has one default for the form and the drafter', () => {
  const created = draftDocumentTemplate(
    [target],
    edit({ label: 'New', documentKind: 'invoice', identityField: number }),
  );
  assert.equal(created.format.dateStyle, DEFAULT_TEMPLATE_DATE_STYLE);
  assert.match(
    readFileSync('apps/web/src/customize-screen.ts', 'utf8'),
    /format\.dateStyle \?\? DEFAULT_TEMPLATE_DATE_STYLE/u,
  );
});

test('an id that is not exactly a listed one never reaches the builder', () => {
  for (const bad of [`${number}/x`, `${queryId}/${po}`, `${po} `, '../' + po])
    assert.throws(
      () =>
        draftDocumentTemplate(
          [target],
          edit({ template: revision.templateId, addFields: [bad] }),
        ),
      /Choose a field from the selected source/u,
      bad,
    );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({
          template: revision.templateId,
          table: { relation: relationId, columns: [`${description}/x`] },
        }),
      ),
    /Choose a field from the selected source/u,
  );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [target],
        edit({ template: revision.templateId, currencyField: `${po}/x` }),
      ),
    /Choose a field from the selected source/u,
  );
});

test('an unrelated edit on a template that shows a field twice succeeds; only added duplicates are refused', () => {
  const [t, rev] = withTemplate({
    layout: [
      { kind: 'heading', text: 'Invoice' },
      { kind: 'field', fieldId: number, label: 'One' },
      { kind: 'field', fieldId: number, label: 'Two' },
    ],
  });
  const member = draftDocumentTemplate(
    [t],
    edit({ template: rev.templateId, heading: 'Bill' }),
  );
  assert.deepEqual(labelsOf(member), { [number]: 'Two' });
  assert.equal(member.layout.filter((b) => b.kind === 'field').length, 2);
  assert.deepEqual(
    member.layout.filter((b) => b.kind === 'field').map((b) => b.label),
    ['One', 'Two'],
  );
  assert.throws(
    () =>
      draftDocumentTemplate(
        [t],
        edit({ template: rev.templateId, fields: [number, number] }),
      ),
    /Show each header field once/u,
  );
});

test('a drafted customerStatement revision keeps its source and compiles', () => {
  const { authored } = accountFixture();
  const renamed = JSON.parse(
    JSON.stringify(authored)
      .replaceAll('custom_fee_note', 'custom_rental_invoice')
      .replaceAll('custom_receipt', 'custom_rental_remittance'),
  ) as V6AuthoredApplicationPackage;
  const release = normalizeApplicationPackage(renamed);
  assert.ok(release.languageVersion === 'v6');
  const template = customerStatementTemplate(
    'ed1d4001-6661-4073-8135-b80000000001',
    'rental_invoice',
  );
  const choices = (record: Record<string, string>, prefix: string) =>
    Object.keys(record).map((role) => ({
      fieldId: statementField(role),
      label: prefix + role,
      kind: record[role]!,
    }));
  const statement: DocumentTemplateTarget = {
    entityId: STATEMENT_ENTITY,
    label: 'Statement',
    queries: [
      {
        queryId: STATEMENT_HEADER,
        fields: choices(STATEMENT_HEADER_FIELDS, '') as never,
      },
    ],
    tables: [
      {
        queryId: STATEMENT_CHILDREN,
        relationId: STATEMENT_PARENT,
        label: 'Items',
        fields: choices(STATEMENT_LINE_FIELDS, 'line ') as never,
      },
    ],
    templates: [template],
  };
  const member = draftDocumentTemplate([statement], {
    kind: 'addDocumentTemplateRevision',
    entity: STATEMENT_ENTITY,
    templateEdit: { template: template.templateId, heading: 'Statement' },
  }) as unknown as DocumentTemplateRevision;
  assert.deepEqual(member.statementSource, template.statementSource);
  const revised = {
    ...member,
    schemaVersion: 'v6',
  } as DocumentTemplateRevision;
  const compiled = compileDocumentTemplates({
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
  assert.equal(compiled.message, undefined, compiled.message);
  assert.equal(
    compiled.templates?.revisions.at(-1)?.documentKind,
    'customerStatement',
  );
  assert.throws(
    () =>
      draftDocumentTemplate([statement], {
        kind: 'addDocumentTemplateRevision',
        entity: STATEMENT_ENTITY,
        templateEdit: {
          label: 'Mine',
          documentKind: 'customerStatement',
          identityField: statementField('identity'),
        },
      }),
    /revise a listed one/u,
  );
});
