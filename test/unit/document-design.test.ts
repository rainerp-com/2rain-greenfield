// OWNER-PRINT-1: the signed-in document design form, its totals and what a
// design may read.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import {
  draftDocumentTemplate,
  parseCustomizationPatch,
  templatePatchFromForm,
  type DocumentTemplateTarget,
} from '../../packages/customization/src/index.js';
import {
  documentSourceField,
  exactDecimalSum,
  type DocumentFieldAuthority,
  type DocumentSourceContext,
} from '../../packages/postgres-provider/src/document-template-sources.js';
import {
  designSubmission,
  renderDocumentDesign,
} from '../../apps/web/src/staff-document-design-screen.js';

const ns = 'northstar.app:';
const query = ns + 'query.sheet_get';
const lines = ns + 'query.sheet_lines_list';
const relation = ns + 'relation.sheet_lines_parent';
const name = ns + 'field.sheet_name';
const words = ns + 'field.sheet_lines_description';
const hours = ns + 'field.sheet_lines_hours';
const target: DocumentTemplateTarget = {
  entityId: ns + 'entity.sheet',
  label: 'Sheet',
  queries: [
    {
      queryId: query,
      fields: [{ fieldId: name, label: 'Name', kind: 'textFieldType' }],
    },
  ],
  tables: [
    {
      queryId: lines,
      relationId: relation,
      label: 'Lines',
      fields: [
        { fieldId: words, label: 'Description', kind: 'textFieldType' },
        { fieldId: hours, label: 'Hours', kind: 'exactDecimalFieldType' },
      ],
    },
  ],
  templates: [],
};
const cell = (field: string) => [lines, relation, field].join('/');
const choices = {
  label: 'Paper',
  documentKind: 'workOrder',
  identity: query + '/' + name,
  heading: 'Work',
  body: 'Opening',
  tableLabel: 'Lines',
  column_0: cell(words),
  column_1: cell(hours),
  total_1: 'on',
  closing: 'Closing',
  locale: 'en-CA',
  timeZone: 'UTC',
  currency: 'CAD',
  dateStyle: 'medium',
  pageSize: 'LETTER',
};

test('totals are the exact decimal sum, whatever the size, sign or scale', () => {
  for (const [values, sum] of [
    [['0.1', '0.2'], '0.3'],
    [['90071992547409.93', '-0.03', '0.10'], '90071992547410.00'],
    [['6', null, '0.500000001', 2], '8.500000001'],
    [['-1.5', '0.25'], '-1.25'],
    [['-0.05', '0.05'], '0.00'],
    [[], '0'],
  ] as const)
    assert.equal(exactDecimalSum(values), sum);
  // A value withheld from the reader is absent, never counted as nothing.
  for (const value of [undefined, 'x', '1e3', 0.5])
    assert.throws(() => exactDecimalSum(['1', value]), /unavailable/u);
});

test('the form and the AI drafter make the same totals and closing text', () => {
  const form = templatePatchFromForm(choices, target, 'one');
  assert.equal(parseCustomizationPatch(form).status, 'parsed');
  assert.deepEqual(
    form.layout.map(({ kind }) => kind),
    ['heading', 'text', 'table', 'text'],
  );
  const drafted = draftDocumentTemplate([target], {
    kind: 'addDocumentTemplateRevision',
    entity: target.entityId,
    templateEdit: {
      label: 'Paper',
      documentKind: 'workOrder',
      identityField: name,
      heading: 'Work',
      text: 'Opening',
      closingText: 'Closing',
      table: { relation, columns: [words, hours], totals: [hours] },
      format: { numberGrouping: false },
      pageNumbers: false,
    },
  });
  assert.deepEqual({ ...drafted, revisionId: '' }, { ...form, revisionId: '' });
  // A later edit that says nothing about them keeps both.
  const { kind: _kind, previousRevisionId: _previous, ...body } = form;
  void [_kind, _previous];
  const revision = {
    ...body,
    schemaVersion: 'v6',
  } as DocumentTemplateRevision;
  const revised = draftDocumentTemplate(
    [{ ...target, templates: [revision] }],
    {
      kind: 'addDocumentTemplateRevision',
      entity: target.entityId,
      templateEdit: { template: form.templateId, heading: 'Work done' },
    },
  );
  assert.deepEqual(revised.layout.slice(1), form.layout.slice(1));
});

test('only a shown number column can be added up', () => {
  assert.throws(
    () => templatePatchFromForm({ ...choices, total_0: 'on' }, target),
    /Only a number column can be added up; "Description" is not one\./u,
  );
  assert.throws(
    () => templatePatchFromForm({ ...choices, total_4: 'on' }, target),
    /Choose the column to add up\./u,
  );
});

test('a design never reads a field that is confidential, restricted or not in the read', () => {
  const field = (classification: DocumentFieldAuthority['classification']) =>
    documentSourceField(
      {
        fields: new Map([
          [name, { classification, fieldKind: 'textFieldType' }],
        ]),
      } as unknown as DocumentSourceContext,
      { selections: [{ fieldId: name }] } as never,
      {
        columns: [
          {
            canonicalFieldId: name,
            fieldContract: { fieldKind: 'textFieldType' },
          },
        ],
      } as never,
      name,
    );
  assert.equal(field('internal').fieldId, name);
  for (const hidden of ['confidential', 'restricted'] as const)
    assert.throws(
      () => field(hidden),
      /unavailable/u,
      'a hidden field was printed',
    );
});

test('the design page posts only its own controls and shows typed text as text', () => {
  assert.equal(designSubmission({ ...choices, designStep: 'other' }), null);
  assert.equal(designSubmission({ ...choices }), null);
  assert.equal(
    designSubmission({ ...choices, designStep: 'preview', designSave: 'a' }),
    null,
  );
  assert.equal(
    designSubmission({ ...choices, entity: 'x', designStep: 'preview' }),
    null,
  );
  assert.deepEqual(
    designSubmission({
      heading: 'a\r\nb',
      field_0: '',
      designStep: 'preview',
    }),
    { step: 'preview', choices: { heading: 'a\nb' } },
  );
  const typed = '"><script>alert(1)</script>';
  const { html } = renderDocumentDesign(
    {
      target,
      back: '/?back',
      href: '/?here',
      revisionId: null,
      choices: { ...choices, heading: typed },
      save: 'token',
      shown: {
        name: typed,
        blocks: [
          { kind: 'heading', text: typed },
          { kind: 'text', text: typed },
          {
            kind: 'table',
            title: typed,
            columns: [typed],
            rows: [[typed]],
            totals: [typed],
          },
        ],
      },
    },
    '',
  );
  assert.doesNotMatch(html, /<script/u);
  assert.match(html, /<tfoot>/u);
});
